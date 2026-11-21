import { Router } from 'express';
import { slotHours, cancelPaymentLink } from '../lib/razorpay.js';
import { groundOwnerId, ownedBy } from '../lib/groundOwner.js';
import { notifyUsers, safeNotify } from '../lib/notify.js';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { authMiddleware, optionalAuth } from '../lib/auth.js';
import { requireAdmin, isAdmin } from '../lib/adminAuth.js';

const router = Router();

const PAGE_SIZE = 30;

// ── LIST / SEARCH ──────────────────────────────────────────────────────────
// GET /grounds?city=Chennai&type=indoor&surface=turf&ball=leather&verified=1
//              &featured=1&q=star&sport=cricket&status=published&cursor=xxx&limit=30
router.get('/', optionalAuth, async (req, res) => {
  try {
    const { sport, city, state, type, surface, ball, verified, featured, q, cursor, status, lat, lng } = req.query;
    const limit = Math.min(Number(req.query.limit) || PAGE_SIZE, 50);

    const where = {};
    // Default to published for non-admins
    where.status = status && isAdmin(req.user?.sub) ? status : { in: ['APPROVED', 'published'] };
    where.permanentlyClosed = false;

    if (sport) where.sport = sport;
    if (city) where.city = { contains: city, mode: 'insensitive' };
    if (state) where.state = { contains: state, mode: 'insensitive' };
    if (type) where.groundType = type;
    if (surface) where.playingSurface = surface;
    if (verified === '1' || verified === 'true') where.verified = true;
    if (featured === '1' || featured === 'true') where.featured = true;
    if (ball) {
      // ballTypes is a JSON array; search for grounds containing this ball type
      where.ballTypes = { array_contains: ball };
    }
    if (q && q.trim()) {
      const needle = q.trim();
      where.OR = [
        { name: { contains: needle, mode: 'insensitive' } },
        { localName: { contains: needle, mode: 'insensitive' } },
        { city: { contains: needle, mode: 'insensitive' } },
        { area: { contains: needle, mode: 'insensitive' } },
        { address: { contains: needle, mode: 'insensitive' } },
      ];
    }

    const dbLimit = (lat && lng) ? 1000 : limit + 1; // Fetch more if sorting by distance

    const grounds = await prisma.ground.findMany({
      where,
      // Verified above unverified, under featured. Grounds publish the moment
      // they are submitted now, so the list mixes vouched-for grounds with ones
      // nobody has checked — and the ordering was the only thing that could say
      // so before you tap in. Rating stays below it: a checked ground with no
      // reviews yet is a safer suggestion than an unchecked one with four stars
      // from its own submitter.
      orderBy: [{ featured: 'desc' }, { verified: 'desc' }, { averageRating: 'desc' }, { createdAt: 'desc' }],
      take: dbLimit,
      ...(cursor && !(lat && lng) ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: {
        images: { where: { imageType: 'cover' }, take: 1 },
        amenities: true,
        _count: { select: { reviews: true, favourites: true } },
      },
    });

    let processedGrounds = grounds;

    // Apply distance sorting if location is provided
    if (lat && lng) {
      const userLat = parseFloat(lat);
      const userLng = parseFloat(lng);
      
      const toRad = (value) => (value * Math.PI) / 180;
      const getDistance = (lat1, lon1, lat2, lon2) => {
        const R = 6371; // km
        const dLat = toRad(lat2 - lat1);
        const dLon = toRad(lon2 - lon1);
        const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
          Math.sin(dLon / 2) * Math.sin(dLon / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return R * c;
      };

      processedGrounds = processedGrounds.map(g => {
        if (g.latitude && g.longitude) {
          return { ...g, distance: getDistance(userLat, userLng, g.latitude, g.longitude) };
        }
        return { ...g, distance: 99999 }; // Unknown location goes to bottom
      });

      processedGrounds.sort((a, b) => a.distance - b.distance);
    }

    const hasMore = processedGrounds.length > limit;
    const page = hasMore ? processedGrounds.slice(0, limit) : processedGrounds;

    // Per-type counts for filter chips
    const baseWhere = { status: 'published', permanentlyClosed: false };
    if (sport) baseWhere.sport = sport;
    if (q && q.trim()) {
      const needle = q.trim();
      baseWhere.OR = [
        { name: { contains: needle, mode: 'insensitive' } },
        { city: { contains: needle, mode: 'insensitive' } },
      ];
    }
    const typeCounts = await prisma.ground.groupBy({
      by: ['groundType'],
      where: baseWhere,
      _count: { _all: true },
    });

    // Admin: how many grounds still want a look.
    //
    // Must match the /admin/requests query exactly — this number is what shows
    // the banner that opens that screen, so counting 'pending' while the queue
    // lists unverified ones would hide the door to a queue that has items in it.
    let pendingCount = 0;
    if (req.user?.sub && isAdmin(req.user.sub)) {
      pendingCount = await prisma.ground.count({
        where: {
          permanentlyClosed: false,
          OR: [{ status: 'pending' }, { status: 'published', verified: false }],
        },
      });
    }

    // User's favourites for this page
    let userFavIds = [];
    if (req.user?.sub) {
      const favs = await prisma.groundFavourite.findMany({
        where: { userId: req.user.sub, groundId: { in: page.map((g) => g.id) } },
        select: { groundId: true },
      });
      userFavIds = favs.map((f) => f.groundId);
    }

    res.json({
      grounds: page,
      hasMore,
      nextCursor: hasMore ? page[page.length - 1]?.id : null,
      typeCounts: typeCounts.reduce((acc, t) => { acc[t.groundType] = t._count._all; return acc; }, {}),
      total: await prisma.ground.count({ where: baseWhere }),
      pendingCount,
      userFavIds,
      isAdmin: req.user?.sub ? isAdmin(req.user.sub) : false,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── DETAIL ─────────────────────────────────────────────────────────────────
router.get('/:id', optionalAuth, async (req, res) => {
  try {
    const ground = await prisma.ground.findUnique({
      where: { id: req.params.id },
      include: {
        images: { orderBy: { displayOrder: 'asc' } },
        openingHours: { orderBy: { id: 'asc' } },
        amenities: true,
        reviews: {
          orderBy: { createdAt: 'desc' },
          take: 20,
        },
        _count: { select: { reviews: true, favourites: true, bookings: true } },
      },
    });
    if (!ground) return res.status(404).json({ error: 'Ground not found' });

    // PUBLIC ACCESS CONTROL:
    // Only approved/published grounds are visible to the public.
    // The owner and admins can see it regardless of status.
    const isOwner = req.user?.sub === ground.ownerId || req.user?.sub === ground.submittedById;
    const isUserAdmin = req.user?.sub && isAdmin(req.user.sub);
    const isPubliclyVisible = ground.status === 'APPROVED' || ground.status === 'published';
    if (!isPubliclyVisible && !isOwner && !isUserAdmin) {
      return res.status(404).json({ error: 'Ground not found' });
    }

    // Check if current user has favourited
    let isFavourited = false;
    if (req.user?.sub) {
      const fav = await prisma.groundFavourite.findUnique({
        where: { userId_groundId: { userId: req.user.sub, groundId: ground.id } },
      });
      isFavourited = !!fav;
    }

    // Resolve reviewer names
    const reviewerIds = [...new Set(ground.reviews.map((r) => r.userId))];
    const users = reviewerIds.length
      ? await prisma.user.findMany({
          where: { id: { in: reviewerIds } },
          select: { id: true, firstName: true, lastName: true, avatarUrl: true },
        })
      : [];
    const userMap = Object.fromEntries(users.map((u) => [u.id, u]));

    res.json({
      ground,
      isFavourited,
      reviewers: userMap,
      isAdmin: req.user?.sub ? isAdmin(req.user.sub) : false,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── SUBMIT GROUND REQUEST ──────────────────────────────────────────────────
const GroundRequestSchema = z.object({
  name: z.string().min(2),
  localName: z.string().optional(),
  description: z.string().optional(),
  category: z.string().optional(),
  groundType: z.string().default('outdoor'),
  playingSurface: z.string().optional(),
  ballTypes: z.array(z.string()).optional(),
  location: z.string().optional(),
  address: z.string().optional(),
  street: z.string().optional(),
  area: z.string().optional(),
  city: z.string().min(1),
  state: z.string().optional(),
  postalCode: z.string().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  phone: z.string().optional(),
  whatsapp: z.string().optional(),
  email: z.string().email().optional().or(z.literal('')),
  website: z.string().optional(),
  imageUrl: z.string().optional(),           // legacy single image
  images: z.array(z.string()).optional(),    // multiple image URLs
  sport: z.string().default('cricket'),
  sports: z.array(z.object({
    sport: z.string(),
    configuration: z.any().optional(),
    pricing: z.any().optional(),
    availability: z.any().optional(),
    facilities: z.any().optional(),
  })).optional(),
  price: z.number().int().min(0).optional(),
  amenities: z.array(z.string()).optional(), // ["Flood Lights", "Parking", ...]
  openTime: z.string().optional(),           // "06:00"
  closeTime: z.string().optional(),          // "22:00"
});

router.post('/', authMiddleware, async (req, res) => {
  try {
    const data = GroundRequestSchema.parse(req.body);

    const SUPPORTED_SPORTS = [
      'badminton', 'basketball', 'boxing', 'cricket', 'football',
      'handball', 'hockey', 'judo', 'kabaddi', 'karate', 'khokho',
      'pickleball', 'skateboard', 'squash', 'tabletennis', 'tennis',
      'volleyball', 'wrestling'
    ];

    let sportsData = data.sports || [];

    // Legacy fallback: If no sports array is provided, but sport is provided, infer it.
    if (sportsData.length === 0 && data.sport) {
      sportsData = [{
        sport: data.sport,
        configuration: {
          groundType: data.groundType,
          playingSurface: data.playingSurface,
          ballTypes: data.ballTypes
        },
        pricing: data.price ? { pricePerHour: data.price } : undefined,
        availability: (data.openTime && data.closeTime) ? { openTime: data.openTime, closeTime: data.closeTime } : undefined,
        facilities: data.amenities || []
      }];
    }

    // Validate against supported sports
    const submittedSports = sportsData.map(s => s.sport.toLowerCase());
    const invalidSports = submittedSports.filter(s => !SUPPORTED_SPORTS.includes(s));
    if (invalidSports.length > 0) {
      return res.status(400).json({ error: `Unsupported sports: ${invalidSports.join(', ')}` });
    }

    // Validate against user's allowed sports
    if (req.user?.sub) {
      const userSportsRows = await prisma.userSport.findMany({
        where: { userId: req.user.sub },
        select: { sport: true }
      });
      const userAllowedSports = userSportsRows.map(row => row.sport.toLowerCase());
      const unauthorizedSports = submittedSports.filter(s => !userAllowedSports.includes(s));
      if (unauthorizedSports.length > 0 && !isAdmin(req.user.sub)) {
        return res.status(403).json({ error: `You are not authorized to configure grounds for: ${unauthorizedSports.join(', ')}` });
      }
    }


    // Extract relational data before creating the ground
    const coverImage = data.imageUrl;
    const imageUrls = data.images || [];
    const amenityNames = data.amenities || [];
    const openTime = data.openTime;
    const closeTime = data.closeTime;
    
    // Backfill legacy fields on root Ground object if missing, for legacy consumers
    if (sportsData.length > 0) {
      const primary = sportsData[0];
      if (!data.sport) data.sport = primary.sport;
      if (!data.groundType && primary.configuration?.groundType) data.groundType = primary.configuration.groundType;
      if (!data.playingSurface && primary.configuration?.playingSurface) data.playingSurface = primary.configuration.playingSurface;
      if (!data.ballTypes && primary.configuration?.ballTypes) data.ballTypes = primary.configuration.ballTypes;
      if (!data.price && primary.pricing?.amount) data.price = primary.pricing.amount;
    }
// Remove non-Ground fields so prisma.ground.create doesn't choke
    delete data.imageUrl;
    delete data.images;
    delete data.amenities;
    delete data.openTime;
    delete data.closeTime;
    delete data.sports;

    // Build GroundImage create array
    const imageCreates = [];
    if (coverImage) {
      imageCreates.push({ imageUrl: coverImage, imageType: 'cover', displayOrder: 0 });
    }
    imageUrls.forEach((url, idx) => {
      // Skip if it's the same as the coverImage (avoid duplicate)
      if (url === coverImage) return;
      imageCreates.push({ imageUrl: url, imageType: 'gallery', displayOrder: idx + 1 });
    });

    // Build GroundAmenity create array
    const amenityCreates = amenityNames.map(name => ({ amenity: name }));

    // Build GroundOpeningHours create array (apply same hours to all 7 days)
    const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const hoursCreates = (openTime && closeTime)
      ? DAYS.map(day => ({ day, openTime, closeTime, isClosed: false }))
      : [];

    const ground = await prisma.ground.create({
      data: {
        ...data,
        ballTypes: data.ballTypes || [],
        submittedById: req.user.sub,
        // Published on submission, unverified until an admin says otherwise.
        //
        // It used to be 'pending', and GET / only returns 'published' — so a
        // submitted ground was invisible to everyone including the person who
        // added it, until someone noticed the queue. A moderation gate nobody
        // is watching does not read as careful, it reads as broken, and it is
        // why this table is empty.
        //
        // `verified` is a separate column and carries the trust instead: a new
        // ground is usable immediately, an approved one is badged and sorts
        // first. Junk is now a takedown rather than a blockage, which is the
        // right trade while the map is empty.
        status: 'PENDING_VERIFICATION',
        verified: false,
        verifications: { create: [{ action: 'SUBMITTED' }] },
        // BOOKING IS NOT SELF-SERVE, and this line is the whole reason the two
        // flags are separate.
        //
        // Listing a ground wrong wastes somebody a phone call. Taking bookings
        // for a ground you do not control takes their money — so anyone may put
        // a ground on the map, and only an admin may make it bookable, after
        // checking the place is real and the submitter has any right to let it.
        //
        // Hardcoded rather than read from `data`: the request schema has no
        // bookingEnabled field, and this makes it impossible for one to be
        // added later and quietly become self-serve.
        bookingEnabled: false,
        location: data.location || data.area || data.address || data.city,
        ...(imageCreates.length > 0 ? { images: { create: imageCreates } } : {}),
        ...(amenityCreates.length > 0 ? { amenities: { create: amenityCreates } } : {}),
        ...(hoursCreates.length > 0 ? { openingHours: { create: hoursCreates } } : {}),
        ...(sportsData.length > 0 ? { sports: { create: sportsData } } : {}),
      },
      include: { images: true, amenities: true, openingHours: true, sports: true },
    });

    res.status(201).json({ success: true, ground });
  } catch (e) {
    if (e.name === 'ZodError') return res.status(400).json({ error: e.errors[0]?.message || 'Validation error' });
    res.status(400).json({ error: e.message });
  }
});

// ── UPDATE GROUND ──────────────────────────────────────────────────────────
router.put('/:id', authMiddleware, async (req, res) => {
  try {
    const groundId = req.params.id;
    const existingGround = await prisma.ground.findUnique({ where: { id: groundId } });
    if (!existingGround) return res.status(404).json({ error: 'Ground not found' });

    // Authorization: User must be admin, or the owner/submitter of the ground
    const isUserAdmin = isAdmin(req.user.sub);
    const isOwner = existingGround.ownerId === req.user.sub || existingGround.submittedById === req.user.sub;
    if (!isUserAdmin && !isOwner) {
      return res.status(403).json({ error: 'You are not authorized to edit this ground' });
    }

    const SUPPORTED_SPORTS = [
      'badminton', 'basketball', 'boxing', 'cricket', 'football',
      'handball', 'hockey', 'judo', 'kabaddi', 'karate', 'khokho',
      'pickleball', 'skateboard', 'squash', 'tabletennis', 'tennis',
      'volleyball', 'wrestling'
    ];

    let data = { ...req.body };
    let sportsData = data.sports;

    // Validate against supported sports and user's allowed sports (if sports are provided)
    if (sportsData && Array.isArray(sportsData) && sportsData.length > 0) {
      const submittedSports = sportsData.map(s => s.sport.toLowerCase());
      const invalidSports = submittedSports.filter(s => !SUPPORTED_SPORTS.includes(s));
      if (invalidSports.length > 0) {
        return res.status(400).json({ error: `Unsupported sports: ${invalidSports.join(', ')}` });
      }

      if (!isUserAdmin) {
        const userSportsRows = await prisma.userSport.findMany({
          where: { userId: req.user.sub },
          select: { sport: true }
        });
        const userAllowedSports = userSportsRows.map(row => row.sport.toLowerCase());
        const unauthorizedSports = submittedSports.filter(s => !userAllowedSports.includes(s));
        if (unauthorizedSports.length > 0) {
          return res.status(403).json({ error: `You are not authorized to configure grounds for: ${unauthorizedSports.join(', ')}` });
        }
      }
    }

    // Legacy fallback/backfill on root ground object if needed
    if (sportsData && Array.isArray(sportsData) && sportsData.length > 0) {
      const primary = sportsData[0];
      if (!data.sport && !existingGround.sport) data.sport = primary.sport;
      if (!data.groundType && primary.configuration?.groundType) data.groundType = primary.configuration.groundType;
      if (!data.playingSurface && primary.configuration?.playingSurface) data.playingSurface = primary.configuration.playingSurface;
      if (!data.ballTypes && primary.configuration?.ballTypes) data.ballTypes = primary.configuration.ballTypes;
      if (data.price === undefined && primary.pricing?.pricePerHour) data.price = primary.pricing.pricePerHour;
    }

    // Remove relational/complex fields before standard Ground update
    delete data.sports;
    delete data.imageUrl;
    delete data.images;
    delete data.amenities;
    delete data.openTime;
    delete data.closeTime;

    // Security: Remove fields that only admins should change
    if (!isUserAdmin) {
      delete data.status;
      delete data.verified;
      delete data.verifiedBy;
      delete data.verifiedAt;
      delete data.bookingEnabled;
      delete data.adminNotes;
      delete data.rejectionReason;
    }

    // (Note: in a full implementation we'd also handle images/amenities updates properly, 
    // but preserving existing PUT behavior for those unless requested to change)

    // Run in transaction
    const updatedGround = await prisma.$transaction(async (tx) => {
      // 1. Update legacy fields
      const updated = await tx.ground.update({
        where: { id: groundId },
        data: data,
      });

      // 2. Upsert GroundSport records if provided
      if (sportsData && Array.isArray(sportsData)) {
        for (const sport of sportsData) {
          await tx.groundSport.upsert({
            where: {
              groundId_sport: { groundId: groundId, sport: sport.sport }
            },
            update: {
              configuration: sport.configuration || {},
              pricing: sport.pricing || {},
              availability: sport.availability || {},
              facilities: sport.facilities || []
            },
            create: {
              groundId: groundId,
              sport: sport.sport,
              configuration: sport.configuration || {},
              pricing: sport.pricing || {},
              availability: sport.availability || {},
              facilities: sport.facilities || []
            }
          });
        }
      }

      return updated;
    });

    res.json({ ground: updatedGround });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ── TOGGLE FAVOURITE ───────────────────────────────────────────────────────
router.post('/:id/favourite', authMiddleware, async (req, res) => {
  try {
    const existing = await prisma.groundFavourite.findUnique({
      where: { userId_groundId: { userId: req.user.sub, groundId: req.params.id } },
    });
    if (existing) {
      await prisma.groundFavourite.delete({ where: { id: existing.id } });
      res.json({ favourited: false });
    } else {
      await prisma.groundFavourite.create({
        data: { userId: req.user.sub, groundId: req.params.id },
      });
      res.json({ favourited: true });
    }
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ── USER'S FAVOURITES ──────────────────────────────────────────────────────
router.get('/user/favourites', authMiddleware, async (req, res) => {
  try {
    const favs = await prisma.groundFavourite.findMany({
      where: { userId: req.user.sub },
      include: {
        ground: {
          include: {
            images: { where: { imageType: 'cover' }, take: 1 },
            amenities: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ grounds: favs.map((f) => f.ground) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── ADD REVIEW ─────────────────────────────────────────────────────────────
router.post('/:id/review', authMiddleware, async (req, res) => {
  try {
    const { rating, review, images } = req.body;
    if (!rating || rating < 1 || rating > 5) return res.status(400).json({ error: 'Rating must be 1-5' });

    const rev = await prisma.groundReview.create({
      data: {
        groundId: req.params.id,
        userId: req.user.sub,
        rating: Number(rating),
        review: review || null,
        images: images || null,
      },
    });

    // Update average rating
    const agg = await prisma.groundReview.aggregate({
      where: { groundId: req.params.id },
      _avg: { rating: true },
      _count: { _all: true },
    });
    await prisma.ground.update({
      where: { id: req.params.id },
      data: {
        averageRating: Math.round((agg._avg.rating || 0) * 10) / 10,
        reviewCount: agg._count._all,
      },
    });

    res.status(201).json({ review: rev });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ── LIST REVIEWS ───────────────────────────────────────────────────────────
router.get('/:id/reviews', async (req, res) => {
  try {
    const reviews = await prisma.groundReview.findMany({
      where: { groundId: req.params.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    const userIds = [...new Set(reviews.map((r) => r.userId))];
    const users = userIds.length
      ? await prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, firstName: true, lastName: true, avatarUrl: true },
        })
      : [];
    res.json({ reviews, users: Object.fromEntries(users.map((u) => [u.id, u])) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── ADMIN: LIST PENDING REQUESTS ───────────────────────────────────────────
router.get('/admin/requests', authMiddleware, requireAdmin, async (req, res) => {
  try {
    // The queue used to be status:'pending'. Nothing is pending any more —
    // grounds publish on submission — so that query would return an empty list
    // for ever and the review screen could never be opened.
    //
    // What needs a human now is a ground nobody has vouched for yet: published
    // and unverified. 'pending' stays in the OR so any row written before this
    // change is not stranded in a state nothing queries.
    const NEEDS_REVIEW = {
      permanentlyClosed: false,
      OR: [
        { status: 'pending' },
        { status: 'published', verified: false },
      ],
    };
    // ?scope=all lists every ground instead. Verifying a ground removes it from
    // the review list, and the bookings switch lives on these cards — so
    // without this the only way to stop bookings on a ground was to have never
    // verified it. An admin has to be able to reach a ground again after
    // approving it.
    const scope = req.query.scope === 'all' ? { permanentlyClosed: false } : refinedNeedsReview;

    const grounds = await prisma.ground.findMany({
      where: scope,
      orderBy: { createdAt: 'desc' },
      include: {
        images: { where: { imageType: 'cover' }, take: 1 },
      },
    });

    // Resolve submitter names
    const submitterIds = [...new Set(grounds.map((g) => g.submittedById).filter(Boolean))];
    const users = submitterIds.length
      ? await prisma.user.findMany({
          where: { id: { in: submitterIds } },
          select: { id: true, firstName: true, lastName: true, phone: true },
        })
      : [];

    res.json({
      grounds,
      submitters: Object.fromEntries(users.map((u) => [u.id, u])),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── ADMIN: VERIFICATION WORKFLOW ──────────────────────────────────────────
router.post('/:id/approve', authMiddleware, requireAdmin, async (req, res) => {
  try {
    const groundId = req.params.id;
    const adminId = req.user.sub;
    
    const ground = await prisma.ground.update({
      where: { id: groundId },
      data: {
        status: 'APPROVED',
        verified: true,
        verifiedBy: adminId,
        verifiedAt: new Date(),
        rejectionReason: null,
        verifications: {
          create: [{ action: 'APPROVED', adminId }]
        }
      }
    });

    // Send notification
    if (ground.submittedById) {
      await prisma.notification.create({
        data: {
          userId: ground.submittedById,
          title: 'Ground Approved',
          message: `Your ground "${ground.name}" has been approved and is now live.`,
          type: 'ground_approved',
          data: { groundId }
        }
      });
    }

    res.json({ success: true, ground });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.post('/:id/reject', authMiddleware, requireAdmin, async (req, res) => {
  try {
    const { reason } = req.body || {};
    if (!reason) return res.status(400).json({ error: 'Rejection reason is required' });

    const groundId = req.params.id;
    const adminId = req.user.sub;

    const ground = await prisma.ground.update({
      where: { id: groundId },
      data: { 
        status: 'REJECTED', 
        rejectionReason: reason,
        verifications: {
          create: [{ action: 'REJECTED', adminId, reason }]
        }
      },
    });

    if (ground.submittedById) {
      await prisma.notification.create({
        data: {
          userId: ground.submittedById,
          title: 'Ground Rejected',
          message: `Your ground "${ground.name}" was rejected. Reason: ${reason}`,
          type: 'ground_rejected',
          data: { groundId }
        }
      });
    }

    res.json({ success: true, ground });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.post('/:id/request-changes', authMiddleware, requireAdmin, async (req, res) => {
  try {
    const { reason } = req.body || {};
    if (!reason) return res.status(400).json({ error: 'Reason for changes is required' });

    const groundId = req.params.id;
    const adminId = req.user.sub;

    const ground = await prisma.ground.update({
      where: { id: groundId },
      data: { 
        status: 'NEEDS_CHANGES', 
        rejectionReason: reason,
        verifications: {
          create: [{ action: 'CHANGES_REQUESTED', adminId, reason }]
        }
      },
    });

    if (ground.submittedById) {
      await prisma.notification.create({
        data: {
          userId: ground.submittedById,
          title: 'Changes Required for Ground',
          message: `Changes are required for your ground "${ground.name}" before it can be published. Reason: ${reason}`,
          type: 'ground_needs_changes',
          data: { groundId }
        }
      });
    }

    res.json({ success: true, ground });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.post('/:id/suspend', authMiddleware, requireAdmin, async (req, res) => {
  try {
    const { reason } = req.body || {};
    if (!reason) return res.status(400).json({ error: 'Suspension reason is required' });

    const groundId = req.params.id;
    const adminId = req.user.sub;

    const ground = await prisma.ground.update({
      where: { id: groundId },
      data: { 
        status: 'SUSPENDED',
        bookingEnabled: false,
        rejectionReason: reason,
        verifications: {
          create: [{ action: 'SUSPENDED', adminId, reason }]
        }
      },
    });

    if (ground.submittedById) {
      await prisma.notification.create({
        data: {
          userId: ground.submittedById,
          title: 'Ground Suspended',
          message: `Your ground "${ground.name}" has been suspended. Reason: ${reason}`,
          type: 'ground_suspended',
          data: { groundId }
        }
      });
    }

    res.json({ success: true, ground });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ── ADMIN: ALLOW / STOP BOOKINGS ───────────────────────────────────────────
// Separate from approve on purpose. Verifying says "this ground is real";
// enabling bookings says "and this submitter may take money for it", which is
// the claim a scammer actually wants and the one worth a second look — the
// ground exists, the pin is right, and whoever listed it has some right to let
// it out. Reversible: the same endpoint switches bookings back off without
// removing the listing.
router.post('/:id/booking', authMiddleware, requireAdmin, async (req, res) => {
  try {
    const enabled = req.body?.enabled !== false;   // default on; pass false to stop
    const ground = await prisma.ground.update({
      where: { id: req.params.id },
      data: { bookingEnabled: enabled },
      select: { id: true, name: true, bookingEnabled: true, verified: true },
    });
    res.json({ success: true, ground });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ── OWNER: BOOKINGS FOR MY GROUNDS ─────────────────────────────────────────
// A ground's owner (see lib/groundOwner.js) sees every booking on their
// grounds, who made it, and whether it was paid online, and answers the
// requests that weren't paid online. Before this the owner had no way to see a
// booking at all: the row was written and nothing read it back.
const slotLabel = (s) => String(s || '').replace(/^\w/, (c) => c.toUpperCase());
const fmtDay = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

router.get('/bookings/owner', authMiddleware, async (req, res) => {
  try {
    const grounds = await prisma.ground.findMany({
      where: ownedBy(req.user.sub),
      select: { id: true, name: true, price: true, bookingEnabled: true, status: true },
      orderBy: { name: 'asc' },
    });
    if (!grounds.length) return res.json({ grounds: [], bookings: [] });
    const rows = await prisma.booking.findMany({
      where: { groundId: { in: grounds.map((g) => g.id) } },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 300,
    });
    const [users, paid] = await Promise.all([
      prisma.user.findMany({
        where: { id: { in: [...new Set(rows.map((b) => b.userId))] } },
        select: { id: true, firstName: true, lastName: true, phone: true, avatarUrl: true },
      }),
      prisma.payment.findMany({
        where: { bookingId: { in: rows.map((b) => b.id) }, status: 'paid' },
        select: { bookingId: true, amount: true, transferAmount: true, paidAt: true },
      }),
    ]);
    const userById = new Map(users.map((u) => [u.id, u]));
    const paidBy = new Map(paid.map((p) => [p.bookingId, p]));
    const groundById = new Map(grounds.map((g) => [g.id, g]));
    res.json({
      grounds,
      bookings: rows.map((b) => {
        const u = userById.get(b.userId);
        const p = paidBy.get(b.id);
        return {
          id: b.id, date: b.date, slot: b.slot, status: b.status, amount: b.amount, createdAt: b.createdAt,
          ground: { id: b.groundId, name: groundById.get(b.groundId)?.name },
          // The booker's phone: the owner has to be able to reach the person
          // who is turning up at their ground.
          booker: u ? { id: u.id, name: `${u.firstName || ''} ${u.lastName || ''}`.trim() || 'Player', phone: u.phone || null, avatarUrl: u.avatarUrl || null } : null,
          payment: p ? { amount: p.amount, transferAmount: p.transferAmount, paidAt: p.paidAt } : null,
        };
      }),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Confirm or decline a booking. Paid online = already confirmed, and declining
// it would need a refund, which goes through Razorpay, not here.
router.post('/bookings/:id/status', authMiddleware, async (req, res) => {
  try {
    const { status } = z.object({ status: z.enum(['confirmed', 'declined']) }).parse(req.body);
    const b = await prisma.booking.findUnique({
      where: { id: req.params.id },
      include: { ground: { select: { name: true, ownerId: true, submittedById: true } } },
    });
    if (!b) return res.status(404).json({ error: 'Booking not found' });
    if (groundOwnerId(b.ground) !== req.user.sub) return res.status(403).json({ error: 'Only the ground’s owner can answer this booking' });
    if (b.status === status) return res.json({ booking: b });
    const paid = await prisma.payment.findFirst({ where: { bookingId: b.id, status: 'paid' }, select: { id: true } });
    if (paid && status === 'declined') {
      return res.status(409).json({ error: 'This booking was paid online. Refund it from your Razorpay payouts before cancelling it.' });
    }
    if (b.status === 'declined' && status === 'confirmed') {
      return res.status(409).json({ error: 'You declined this booking — ask them to book again.' });
    }
    if (b.status === 'cancelled') return res.status(409).json({ error: 'The player cancelled this booking.' });
    const booking = await prisma.booking.update({ where: { id: b.id }, data: { status } });
    if (status === 'declined') {
      // Close any payment link still open so it can't be paid after the "no".
      const open = await prisma.payment.findMany({ where: { bookingId: b.id, status: 'created' } });
      for (const p of open) {
        await cancelPaymentLink(p.linkId).catch(() => {});
        await prisma.payment.update({ where: { id: p.id }, data: { status: 'cancelled' } });
      }
    }
    await safeNotify(() => notifyUsers([b.userId], {
      type: 'ground_booking',
      title: status === 'confirmed' ? 'Booking confirmed' : 'Booking declined',
      message: status === 'confirmed'
        ? `${b.ground.name} — ${slotLabel(b.slot)}, ${fmtDay(b.date)} is yours.`
        : `${b.ground.name} can’t take your booking for ${slotLabel(b.slot)}, ${fmtDay(b.date)}.`,
      data: { screen: 'MyBookings' },
    }));
    res.json({ booking });
  } catch (e) {
    if (e.name === 'ZodError') return res.status(400).json({ error: 'status must be confirmed or declined' });
    res.status(500).json({ error: e.message });
  }
});

// ── BOOKER: MY BOOKINGS ────────────────────────────────────────────────────
// The player's side: every ground they've booked, its state, and — for a
// booking waiting on online payment — the way to pay it (payments.js).
router.get('/bookings/mine', authMiddleware, async (req, res) => {
  try {
    const rows = await prisma.booking.findMany({
      where: { userId: req.user.sub },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 200,
      include: { ground: { select: { id: true, name: true, city: true, address: true, phone: true, price: true } } },
    });
    const paid = rows.length
      ? await prisma.payment.findMany({
          where: { bookingId: { in: rows.map((b) => b.id) }, status: 'paid' },
          select: { bookingId: true, amount: true, paidAt: true },
        })
      : [];
    const paidBy = new Map(paid.map((p) => [p.bookingId, p]));
    res.json({
      bookings: rows.map((b) => ({
        id: b.id, date: b.date, slot: b.slot, status: b.status, amount: b.amount, createdAt: b.createdAt,
        ground: b.ground,
        payment: paidBy.get(b.id) ? { amount: paidBy.get(b.id).amount, paidAt: paidBy.get(b.id).paidAt } : null,
      })),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// The booker calls it off. A paid booking is between them and the ground —
// the refund goes through Razorpay, so it isn't a one-tap cancel here.
router.post('/bookings/:id/cancel', authMiddleware, async (req, res) => {
  try {
    const b = await prisma.booking.findUnique({
      where: { id: req.params.id },
      include: { ground: { select: { name: true, ownerId: true, submittedById: true } } },
    });
    if (!b || b.userId !== req.user.sub) return res.status(404).json({ error: 'Booking not found' });
    if (['cancelled', 'declined'].includes(b.status)) return res.json({ booking: b });
    if (await prisma.payment.findFirst({ where: { bookingId: b.id, status: 'paid' }, select: { id: true } })) {
      return res.status(409).json({ error: 'You paid for this online — call the ground to cancel and arrange the refund.' });
    }
    const booking = await prisma.booking.update({ where: { id: b.id }, data: { status: 'cancelled' } });
    const open = await prisma.payment.findMany({ where: { bookingId: b.id, status: 'created' } });
    for (const p of open) {
      await cancelPaymentLink(p.linkId).catch(() => {});
      await prisma.payment.update({ where: { id: p.id }, data: { status: 'cancelled' } });
    }
    const ownerId = groundOwnerId(b.ground);
    if (ownerId && ownerId !== req.user.sub) {
      await safeNotify(() => notifyUsers([ownerId], {
        type: 'ground_booking',
        title: 'Booking cancelled',
        message: `${b.ground.name} — ${slotLabel(b.slot)}, ${fmtDay(b.date)} is free again.`,
        data: { screen: 'OwnerBookings' },
      }));
    }
    res.json({ booking });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── BOOK GROUND (legacy-compatible) ────────────────────────────────────────
const BookingSchema = z.object({
  groundId: z.string(),
  date: z.string(),
  slot: z.string(),
});

router.post('/book', authMiddleware, async (req, res) => {
  try {
    const data = BookingSchema.parse(req.body);

    // Not every ground takes bookings. Most are a listing — an address, a
    // photo and a phone number — and `bookingEnabled` has been on the model
    // since the beginning to say which is which, checked nowhere: this handler
    // would write a Booking row against any id a client sent, including a
    // ground that does not exist, one still pending review, and one whose owner
    // has never agreed to take bookings through the app.
    const ground = await prisma.ground.findUnique({
      where: { id: data.groundId },
      select: {
        id: true, name: true, status: true, bookingEnabled: true, permanentlyClosed: true,
        price: true, ownerId: true, submittedById: true,
      },
    });
    if (!ground) return res.status(404).json({ error: 'Ground not found' });
    if ((ground.status !== 'APPROVED' && ground.status !== 'published') || ground.permanentlyClosed) {
      return res.status(409).json({ error: 'This ground is not open for bookings' });
    }
    if (!ground.bookingEnabled) {
      // 409 rather than 403: nothing is wrong with the caller, this ground is
      // simply listed rather than bookable, and the client should show the
      // phone number instead.
      return res.status(409).json({ error: `${ground.name} is listed for reference — contact the ground directly to book` });
    }

    // A ground with an hourly rate whose owner has set up payouts is paid
    // online (POST /payments/ground-booking) and confirmed when paid; any
    // other ground stays a request the owner settles directly, as before.
    const ownerId = groundOwnerId(ground);
    const owner = ground.price > 0 && ownerId
      ? await prisma.user.findUnique({ where: { id: ownerId }, select: { payoutAccountId: true } })
      : null;
    const payOnline = !!owner?.payoutAccountId;
    const booking = await prisma.booking.create({
      data: {
        ...data, date: new Date(data.date), userId: req.user.sub,
        ...(payOnline ? { status: 'pending_payment', amount: ground.price * slotHours(data.slot) } : {}),
      },
    });
    // Tell the owner. A paid booking announces itself when the money lands
    // (payments.js settle()); a plain request needs their answer now.
    if (!payOnline && ownerId && ownerId !== req.user.sub) {
      await safeNotify(() => notifyUsers([ownerId], {
        type: 'ground_booking',
        title: 'New booking request',
        message: `${ground.name} — ${slotLabel(data.slot)}, ${fmtDay(booking.date)}. Confirm or decline it.`,
        data: { screen: 'OwnerBookings' },
      }));
    }
    res.status(201).json({ booking, payOnline });
  } catch (e) {
    if (e.name === 'ZodError') return res.status(400).json({ error: e.errors[0]?.message || 'Validation error' });
    res.status(400).json({ error: e.message });
  }
});

export default router;

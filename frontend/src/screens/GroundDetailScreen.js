import React, { useState, useEffect, useRef } from 'react';
import { AppImage, Button } from '../components/ui';
import EmptyState from '../components/EmptyState';
import { type, type as typeScale, radius as radiusScale, fixed } from '../theme/tokens';
import { View, Text, StyleSheet, Image, TouchableOpacity, Platform, Linking, Animated, ScrollView, Dimensions, Share, Modal, TouchableWithoutFeedback, TextInput } from 'react-native';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';
import Icon from 'react-native-vector-icons/Ionicons';
// The sports registry stores MaterialCommunityIcons names, and this screen's
// Icon is Ionicons — the two sets do not overlap, so the sport glyph needs its
// own import rather than silently rendering nothing.
import MCIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import { sportMeta } from '../sports';
import MapView, { Marker } from 'react-native-maps';
import LegendsApi from '../services/LegendsApi';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { pav } from '../theme/pavilion';

import { payThroughLink, announceBookingPayment } from '../utils/payments';
import { showToast } from '../components/Toast';
import { getCurrentUser } from '../utils/currentUser';
import KeyboardSafe from '../components/KeyboardSafe';
import { localISODate, fmtWeekday, fmtPrice } from '../utils/format';
const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const HEADER_HEIGHT = 300;

function DetailSkeleton({ DS }) {
  const pulseAnim = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 0.3, duration: 800, useNativeDriver: true }),
      ])
    ).start();
  }, [pulseAnim]);

  return (
    <View style={{ flex: 1, backgroundColor: DS.bg }}>
      <Animated.View style={{ height: HEADER_HEIGHT, backgroundColor: DS.surfaceHigh, opacity: pulseAnim }} />
      <View style={{ padding: 20, backgroundColor: DS.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, marginTop: -24 }}>
        <Animated.View style={{ width: '60%', height: 32, borderRadius: radiusScale.sm, backgroundColor: DS.surfaceHigh, opacity: pulseAnim, marginBottom: 8 }} />
        <Animated.View style={{ width: '40%', height: 20, borderRadius: radiusScale.sm, backgroundColor: DS.surfaceHigh, opacity: pulseAnim, marginBottom: 24 }} />
        <Animated.View style={{ width: '100%', height: 1, backgroundColor: DS.surfaceHigh, opacity: pulseAnim, marginBottom: 24 }} />
        
        <Animated.View style={{ width: '30%', height: 24, borderRadius: radiusScale.sm, backgroundColor: DS.surfaceHigh, opacity: pulseAnim, marginBottom: 12 }} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          <Animated.View style={{ width: 100, height: 40, borderRadius: radiusScale.md, backgroundColor: DS.surfaceHigh, opacity: pulseAnim }} />
          <Animated.View style={{ width: 140, height: 40, borderRadius: radiusScale.md, backgroundColor: DS.surfaceHigh, opacity: pulseAnim }} />
          <Animated.View style={{ width: 120, height: 40, borderRadius: radiusScale.md, backgroundColor: DS.surfaceHigh, opacity: pulseAnim }} />
        </View>
      </View>
    </View>
  );
}

export default function GroundDetailScreen({ route, navigation }) {
  const { id } = route.params;
  const [ground, setGround] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null); // 'missing' | 'error'
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [isLightboxVisible, setLightboxVisible] = useState(false);
  const [activeLightboxIndex, setActiveLightboxIndex] = useState(0);
  
  // Reviews state
  const [reviews, setReviews] = useState([]);
  const [reviewUsers, setReviewUsers] = useState({});
  const [isReviewModalVisible, setReviewModalVisible] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewText, setReviewText] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  // Booking state
  const [isBookingModalVisible, setBookingModalVisible] = useState(false);
  const [bookingDate, setBookingDate] = useState(localISODate());
  const [bookingSlot, setBookingSlot] = useState('Morning (6AM - 10AM)');
  const [submittingBooking, setSubmittingBooking] = useState(false);
  
  // Weather state
  const [weather, setWeather] = useState(null);
  
  const DS = useTheme().colors;
  const P = pav(DS);
  const styles = useThemedStyles(makeStyles);
  
  const scrollY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    loadGround();
  }, [id]);

  const loadGround = async () => {
    setLoading(true);
    setLoadError(null);
    const res = await LegendsApi.getGroundDetail(id);
    if (res.success) {
      setGround(res.data.ground);
    } else {
      // A dropped connection used to read as "Ground not found" with no retry.
      setLoadError(/not found/i.test(res.error || '') ? 'missing' : 'error');
    }
    const revRes = await LegendsApi.getGroundReviews(id);
    if (revRes.success) {
      setReviews(revRes.data.reviews || []);
      setReviewUsers(revRes.data.users || {});
    }

    // Fetch Weather if coordinates exist
    const g = res.data?.ground;
    if (g && g.latitude && g.longitude) {
      try {
        const wRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${g.latitude}&longitude=${g.longitude}&daily=weathercode,temperature_2m_max,temperature_2m_min&timezone=auto`);
        const wData = await wRes.json();
        if (wData.daily) {
          setWeather({
            max: wData.daily.temperature_2m_max[0],
            min: wData.daily.temperature_2m_min[0],
            code: wData.daily.weathercode[0]
          });
        }
      } catch (err) {
        console.log("Weather fetch failed", err);
      }
    }

    setLoading(false);
  };

  const submitReview = async () => {
    if (submittingReview) return;
    setSubmittingReview(true);
    const res = await LegendsApi.addGroundReview(id, { rating: reviewRating, review: reviewText });
    setSubmittingReview(false);
    if (res.success) {
      setReviewModalVisible(false);
      setReviewText('');
      setReviewRating(5);
      loadGround(); // refresh ground and reviews to get updated averages
      showToast('Review submitted successfully!', 'success');
    } else {
      showToast(res.error || 'Failed to submit review', 'error');
    }
  };

  const submitBooking = async () => {
    if (submittingBooking) return;
    setSubmittingBooking(true);
    const res = await LegendsApi.bookGround(id, bookingDate, bookingSlot);
    if (res.success && res.payOnline) {
      // Paid online: the slot is the owner's once the payment lands.
      const r = await payThroughLink(() => LegendsApi.payGroundBooking(res.data.id));
      setSubmittingBooking(false);
      setBookingModalVisible(false);
      announceBookingPayment(r);
      return;
    }
    setSubmittingBooking(false);
    if (res.success) {
      setBookingModalVisible(false);
      showToast('Sent to the ground — tap to see your bookings.', 'success', 3400, { title: 'Booking requested', onPress: () => navigation.navigate('MyBookings') });
    } else {
      showToast(res.error || 'Failed to book ground', 'error');
    }
  };

  const openMaps = () => {
    if (ground.googleMapsUrl) {
      Linking.openURL(ground.googleMapsUrl);
    } else if (ground.latitude && ground.longitude) {
      const url = Platform.select({
        ios: `maps:0,0?q=${ground.name}@${ground.latitude},${ground.longitude}`,
        android: `geo:0,0?q=${ground.latitude},${ground.longitude}(${ground.name})`
      });
      Linking.openURL(url);
    }
  };

  const openPhone = () => {
    if (ground.phone) {
      Linking.openURL(`tel:${ground.phone}`);
    }
  };

  const handleShare = async () => {
    try {
      const message = `Check out ${ground.name} on Pavilion!\n${ground.location || ground.address}\n\nBook now via our app.`;
      await Share.share({
        message,
        title: `Book ${ground.name}`
      });
    } catch (error) {
      console.log(error.message);
    }
  };

  const handleImageScroll = (event) => {
    const slide = Math.ceil(event.nativeEvent.contentOffset.x / event.nativeEvent.layoutMeasurement.width - 0.1);
    if (slide !== activeImageIndex) setActiveImageIndex(slide);
  };

  if (loading) {
    return <DetailSkeleton DS={DS} />;
  }

  if (!ground) {
    return (
      <View style={[styles.container, { justifyContent: 'center' }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" hitSlop={8} style={styles.backButton} onPress={() => navigation.goBack()}>
          <Icon name="arrow-back" size={24} color={DS.white} />
        </TouchableOpacity>
        {loadError === 'error' ? (
          <EmptyState icon="cloud-off-outline" title="Couldn't load this ground"
            subtitle="Check your connection and try again."
            action={{ label: 'Try again', icon: 'refresh', onPress: loadGround }} />
        ) : (
          <EmptyState icon="map-marker-off-outline" title="Ground not found"
            subtitle="It may have been removed, or the link is out of date."
            action={{ label: 'Go back', onPress: () => navigation.goBack() }} />
        )}
      </View>
    );
  }

  // Was a via.placeholder.com URL when a ground had no photos — a third-party
  // request to draw the words "No Image", on the screen someone opens at a
  // ground on weak signal. Empty is the truth; the header draws its own.
  const images = ground.images?.length > 0 ? ground.images.map(img => img.imageUrl) : [];

  const rating = ground.averageRating ? ground.averageRating.toFixed(1) : 'New';
  const reviewsCount = ground.reviewCount || 0;

  const headerOpacity = scrollY.interpolate({
    inputRange: [HEADER_HEIGHT - 100, HEADER_HEIGHT - 20],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });

  return (
    <View style={styles.container}>
      {/* STICKY HEADER */}
      <Animated.View style={[styles.stickyHeader, { opacity: headerOpacity, backgroundColor: DS.bg + 'E6' }]}>
        <Text style={styles.stickyTitle} numberOfLines={1}>{ground.name}</Text>
      </Animated.View>

      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" hitSlop={8} style={styles.backButton} onPress={() => { ReactNativeHapticFeedback.trigger("selection"); navigation.goBack(); }}>
        <Icon name="arrow-back" size={24} color={DS.white} />
      </TouchableOpacity>

      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Share" hitSlop={8} style={styles.shareButton} onPress={() => { ReactNativeHapticFeedback.trigger("selection"); handleShare(); }}>
        <Icon name="share-social" size={22} color={DS.white} />
      </TouchableOpacity>

      <Animated.ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        style={styles.scrollContainer}
        bounces={false}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: false })}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: 100 }}
      >
        {/* CAROUSEL IMAGE */}
        <View style={styles.imageContainer}>
          {images.length === 0 && (
            <View style={[styles.coverImage, { backgroundColor: DS.surfaceHigh, alignItems: 'center', justifyContent: 'center' }]}>
              <MCIcon name={sportMeta(ground.sport).icon} size={54} color={DS.textMuted} />
              <Text style={{ color: DS.textMuted, fontSize: type.caption.fontSize, fontWeight: '700', marginTop: 8 }}>No photos yet</Text>
            </View>
          )}
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onScroll={handleImageScroll}
            scrollEventThrottle={16}
            style={{ flex: 1 }}
          >
            {images.map((img, i) => (
              <TouchableWithoutFeedback accessibilityRole="button" key={i} onPress={() => { setActiveLightboxIndex(i); setLightboxVisible(true); }}>
                <View><AppImage uri={img} style={styles.coverImage} fallbackIcon="stadium-variant" /></View>
              </TouchableWithoutFeedback>
            ))}
          </ScrollView>
          <View style={styles.pagination}>
            {images.map((_, i) => (
              <View key={i} style={[styles.dot, activeImageIndex === i && styles.activeDot]} />
            ))}
          </View>
        </View>

        <View style={styles.content}>
          {/* TITLE & META */}
          <View style={{ marginBottom: 24 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[styles.title, { flexShrink: 1 }]}>{ground.name}</Text>
              {!!ground.verified && (
                <Icon name="checkmark-circle" size={19} color={DS.lime} style={{ marginLeft: 7 }} />
              )}
            </View>
            <Text style={styles.subtitle}>{ground.area || ground.city || ground.location}</Text>

            {/* Anyone can add a ground, so the page has to say whether anyone
                has checked this one. Stated positively where it is true and
                factually where it is not — "not verified yet" is the honest
                status of a new listing, not a warning about it. */}
            <View style={[styles.trustRow, ground.verified && styles.trustRowOn]}>
              <Icon
                /* Ionicons here, not MaterialCommunityIcons — this screen imports a
                   different set to the grounds list, and the names do not overlap. */
                name={ground.verified ? 'shield-checkmark' : 'alert-circle-outline'}
                size={15}
                color={ground.verified ? DS.lime : DS.textMuted}
              />
              <Text style={[styles.trustText, ground.verified && { color: DS.lime }]}>
                {ground.verified
                  ? 'Verified ground — checked by Local Legends'
                  : 'Not verified yet — added by a player, confirm details before you travel'}
              </Text>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12 }}>
              <MCIcon name={sportMeta(ground.sport).icon} size={14} color={DS.textPrimary} />
              <Text style={{ color: DS.textPrimary, fontWeight: '700', fontSize: type.callout.fontSize, marginLeft: 6 }}>{sportMeta(ground.sport).name}</Text>
              <Text style={{ color: DS.textMuted, fontSize: type.callout.fontSize, marginHorizontal: 8 }}>•</Text>
              <Text style={{ color: DS.textPrimary, fontWeight: '700', fontSize: type.callout.fontSize }}>{rating} <Icon name="star" size={12} color={DS.medalGold} /></Text>
              <Text style={{ color: DS.textMuted, fontSize: type.callout.fontSize, marginLeft: 4 }}>({reviewsCount} ratings)</Text>
            </View>
          </View>

          {/* ADDRESS SECTION */}
          <View style={styles.section}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
              <Icon name="location-outline" size={20} color={DS.textMuted} style={{ marginTop: 2 }} />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.paragraph}>{ground.address || ground.location}</Text>
                <View style={{ flexDirection: 'row', marginTop: 16, gap: 12 }}>
                  <TouchableOpacity accessibilityRole="button" style={styles.pillBtn} onPress={openMaps}>
                    <Text style={styles.pillBtnText}>Get Directions</Text>
                  </TouchableOpacity>
                  {ground.phone && (
                    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Call ${ground.name}`} hitSlop={8} style={[styles.pillBtn, { paddingHorizontal: 16 }]} onPress={openPhone}>
                      <Icon name="call" size={16} color={DS.textPrimary} />
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            </View>
          </View>

          <View style={styles.divider} />

          {/* VENUE INFO */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Venue info</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 12 }}>
              <View style={styles.infoChip}><Text style={styles.infoChipText}>Pitch: 6 Nets</Text></View>
              <View style={styles.infoChip}><Text style={styles.infoChipText}>Equipment Provided</Text></View>
              {ground.playingSurface && <View style={styles.infoChip}><Text style={styles.infoChipText}>{ground.playingSurface}</Text></View>}
              <View style={styles.infoChip}><Text style={styles.infoChipText}>Artificial Turf</Text></View>
            </View>
          </View>

          <View style={styles.divider} />

          {/* AMENITIES */}
          {ground.amenities && ground.amenities.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Amenities</Text>
              <View style={{ marginTop: 12 }}>
                {ground.amenities.map(a => (
                  <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 16 }}>
                    <Icon name="checkmark-circle" size={20} color={DS.textMuted} />
                    <Text style={{ color: DS.textPrimary, fontSize: type.body.fontSize, marginLeft: 12 }}>{a.amenity}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {ground.amenities && ground.amenities.length > 0 && <View style={styles.divider} />}

          {/* REVIEWS */}
          <View style={styles.section}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={styles.sectionTitle}>Reviews</Text>
              <TouchableOpacity accessibilityRole="button" onPress={() => setReviewModalVisible(true)}>
                <Text style={{ color: DS.lime, fontWeight: '700', fontSize: type.callout.fontSize }}>Write Review</Text>
              </TouchableOpacity>
            </View>
            <View style={{ marginTop: 16, flexDirection: 'row', alignItems: 'center' }}>
              <Icon name="star" size={24} color={DS.medalGold} />
              <Text style={{ fontSize: type.title2.fontSize, fontWeight: '800', color: DS.textPrimary, marginLeft: 8 }}>{rating}</Text>
              <Text style={{ fontSize: type.callout.fontSize, color: DS.textMuted, marginLeft: 8, marginTop: 6 }}>/ 5 ({reviewsCount} reviews)</Text>
            </View>

            {reviews.length > 0 && (
              <View style={{ marginTop: 24 }}>
                {reviews.map(r => {
                  const author = reviewUsers[r.userId];
                  return (
                    <View key={r.id} style={{ marginBottom: 16, padding: 12, backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.md }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
                        <View style={{ width: 32, height: 32, borderRadius: radiusScale.full, backgroundColor: DS.surface, alignItems: 'center', justifyContent: 'center' }}>
                          {author?.avatarUrl ? <Image source={{ uri: author.avatarUrl }} style={{ width: 32, height: 32, borderRadius: radiusScale.full }} /> : <Text style={{ color: DS.textPrimary, fontWeight: '700' }}>{(author?.firstName || 'U')[0]}</Text>}
                        </View>
                        <View style={{ marginLeft: 10, flex: 1 }}>
                          <Text style={{ color: DS.textPrimary, fontWeight: '700', fontSize: type.callout.fontSize }}>{author?.firstName} {author?.lastName}</Text>
                          <View style={{ flexDirection: 'row', marginTop: 2 }}>
                            {[1, 2, 3, 4, 5].map(star => (
                              <Icon key={star} name="star" size={12} color={star <= r.rating ? DS.medalGold : DS.border} />
                            ))}
                          </View>
                        </View>
                      </View>
                      {r.review ? <Text style={{ color: DS.textPrimary, fontSize: type.callout.fontSize, lineHeight: 20 }}>{r.review}</Text> : null}
                    </View>
                  );
                })}
              </View>
            )}
          </View>

          <View style={styles.divider} />

          {/* WEATHER WIDGET */}
          {weather && (
            <View style={{ backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.lg, padding: 16, marginBottom: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View>
                <Text style={{ color: DS.textMuted, fontSize: type.footnote.fontSize, fontWeight: '700', textTransform: 'uppercase', marginBottom: 4 }}>Today's Weather</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={{ color: DS.textPrimary, fontSize: type.title2.fontSize, fontWeight: '800' }}>{weather.max}°C</Text>
                  <Text style={{ color: DS.textMuted, fontSize: type.body.fontSize, marginLeft: 8, fontWeight: '600' }}>/ {weather.min}°C</Text>
                </View>
              </View>
              <View style={{ backgroundColor: DS.surface, width: 48, height: 48, borderRadius: radiusScale.full, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={weather.code < 3 ? "sunny" : weather.code < 60 ? "partly-sunny" : "rainy"} size={24} color={weather.code < 3 ? DS.medalGold : weather.code < 60 ? DS.textMuted : DS.blueSoft} />
              </View>
            </View>
          )}

          {/* VENUE RULES */}
          {/* Only what the owner wrote. A ground with no description was given
              three invented "venue rules" (no outside food, and so on) that
              nobody at the ground had ever set. */}
          {!!ground.description && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>About this ground</Text>
            <View style={{ marginTop: 12 }}>
              {ground.description.split('\n').filter((l) => l.trim()).map((rule, idx) => (
                <View key={idx} style={{ flexDirection: 'row', marginBottom: 8, paddingRight: 16 }}>
                  <Text style={{ color: DS.textMuted, fontSize: type.body.fontSize, marginRight: 8 }}>•</Text>
                  <Text style={{ color: DS.textPrimary, fontSize: type.subhead.fontSize, lineHeight: 22, flex: 1 }}>{rule.replace(/^•\s*/, '')}</Text>
                </View>
              ))}
            </View>
          </View>
          )}

        </View>
      </Animated.ScrollView>

      {/* BOTTOM ACTION BAR
          Most grounds are a listing — an address and a phone number — and only
          an admin turns bookings on, after checking the place is real and the
          person listing it may actually let it out. Offering "Book Now" on the
          rest sends the user into a request the server refuses with a 409. */}
      <View style={styles.bottomBar}>
        <View style={styles.priceCol}>
          {ground.price ? (
            <>
              <Text style={styles.priceLabel}>Starting from</Text>
              <Text style={styles.priceVal}>{fmtPrice(ground.price)} <Text style={styles.priceUnit}>/ hr</Text></Text>
            </>
          ) : (
            /* The fallback here used to be ₹500/hr, invented for any ground
               whose owner never gave a rate. A made-up price on a booking
               screen is the one number that must never be a guess. */
            <>
              <Text style={styles.priceLabel}>Price</Text>
              <Text style={styles.priceVal}>Ask the ground</Text>
            </>
          )}
        </View>

        {/* Your own ground: you don't book it, you answer its bookings. */}
        {(ground.ownerId || ground.submittedById) && (ground.ownerId || ground.submittedById) === getCurrentUser()?.id ? (
          <Button label="Bookings" icon="calendar-check-outline" onPress={() => navigation.navigate('OwnerBookings')} />
        ) : ground.bookingEnabled ? (
          <Button label="Book now" icon="calendar-plus" onPress={() => setBookingModalVisible(true)} />
        ) : ground.phone ? (
          <Button label="Call ground" icon="phone"
            onPress={() => Linking.openURL(`tel:${String(ground.phone).replace(/\s/g, '')}`).catch(() => {})} />
        ) : (
          <View style={[styles.bookBtn, { backgroundColor: DS.surfaceHigh }]}>
            <Text style={[styles.bookBtnText, { color: DS.textMuted }]}>Listed only</Text>
          </View>
        )}
      </View>

      {/* FULLSCREEN LIGHTBOX MODAL */}
      <Modal visible={isLightboxVisible} transparent={true} animationType="fade" onRequestClose={() => setLightboxVisible(false)}>
        <View style={{ flex: 1, backgroundColor: fixed.blackA(0.95) }}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} style={{ position: 'absolute', top: Platform.OS === 'ios' ? 50 : 20, right: 20, zIndex: 20, padding: 8 }} onPress={() => setLightboxVisible(false)}>
            <Icon name="close" size={32} color={DS.white} />
          </TouchableOpacity>
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            contentOffset={{ x: activeLightboxIndex * SCREEN_WIDTH, y: 0 }}
          >
            {images.map((img, i) => (
              <View key={i} style={{ width: SCREEN_WIDTH, height: SCREEN_HEIGHT, justifyContent: 'center', alignItems: 'center' }}>
                <Image source={{ uri: img }} style={{ width: '100%', height: '80%', resizeMode: 'contain' }} />
              </View>
            ))}
          </ScrollView>
        </View>
      </Modal>

      {/* WRITE REVIEW MODAL */}
      <Modal visible={isReviewModalVisible} transparent={true} animationType="slide" onRequestClose={() => setReviewModalVisible(false)}><KeyboardSafe>
        <View style={{ flex: 1, backgroundColor: DS.overlay, justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: DS.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, minHeight: 350 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
              <Text style={{ fontSize: type.title3.fontSize, fontWeight: '800', color: DS.textPrimary }}>Write a Review</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} onPress={() => setReviewModalVisible(false)}>
                <Icon name="close" size={24} color={DS.textPrimary} />
              </TouchableOpacity>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'center', marginBottom: 24, gap: 12 }}>
              {[1, 2, 3, 4, 5].map(star => (
                <TouchableOpacity accessibilityRole="radio" accessibilityLabel={`${star} star${star === 1 ? '' : 's'}`} accessibilityState={{ checked: reviewRating === star }} hitSlop={8} key={star} onPress={() => setReviewRating(star)}>
                  <Icon name="star" size={40} color={star <= reviewRating ? DS.medalGold : DS.border} />
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={{ backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.md, padding: 16, color: DS.textPrimary, fontSize: type.body.fontSize, minHeight: 120, textAlignVertical: 'top' }}
              placeholder="Share your experience..."
              placeholderTextColor={DS.textMuted}
              multiline
              value={reviewText}
              onChangeText={setReviewText}
            />
            <Button label="Submit review" fullWidth loading={submittingReview} onPress={submitReview} style={{ marginTop: 24 }} />
          </View>
        </View>
      </KeyboardSafe></Modal>

      {/* BOOKING MODAL */}
      <Modal visible={isBookingModalVisible} transparent={true} animationType="slide" onRequestClose={() => setBookingModalVisible(false)}>
        <View style={{ flex: 1, backgroundColor: DS.overlay, justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: DS.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, minHeight: 400 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
              <Text style={{ fontSize: type.title3.fontSize, fontWeight: '800', color: DS.textPrimary }}>Book Ground</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} onPress={() => setBookingModalVisible(false)}>
                <Icon name="close" size={24} color={DS.textPrimary} />
              </TouchableOpacity>
            </View>
            
            <Text style={{ fontSize: type.callout.fontSize, fontWeight: '700', color: DS.textMuted, marginBottom: 8, textTransform: 'uppercase' }}>Select Date</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 24 }}>
              {Array.from({length: 14}).map((_, i) => {
                const d = new Date();
                d.setDate(d.getDate() + i);
                const iso = localISODate(d);   // same local day the chip shows
                const isSelected = bookingDate === iso;
                const dayName = fmtWeekday(d);
                const dayNum = d.getDate();
                return (
                  <TouchableOpacity key={iso} onPress={() => setBookingDate(iso)} accessibilityRole="radio" accessibilityState={{ checked: isSelected }} style={{ width: 64, height: 72, borderRadius: radiusScale.lg, backgroundColor: isSelected ? DS.lime : DS.surfaceHigh, alignItems: 'center', justifyContent: 'center', marginRight: 12, borderWidth: 1, borderColor: isSelected ? DS.lime : DS.border }}>
                    <Text numberOfLines={1} style={{ fontSize: type.caption.fontSize, fontWeight: '700', color: isSelected ? DS.bg : DS.textMuted, marginBottom: 4 }}>{dayName}</Text>
                    <Text style={{ fontSize: type.title3.fontSize, fontWeight: '800', color: isSelected ? DS.bg : DS.textPrimary }}>{dayNum}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <Text style={{ fontSize: type.callout.fontSize, fontWeight: '700', color: DS.textMuted, marginBottom: 8, textTransform: 'uppercase' }}>Select Slot</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 32 }}>
              {['Morning (6AM - 10AM)', 'Afternoon (11AM - 3PM)', 'Evening (4PM - 8PM)'].map(slot => {
                const isSelected = bookingSlot === slot;
                return (
                  <TouchableOpacity key={slot} onPress={() => setBookingSlot(slot)} accessibilityRole="radio" accessibilityLabel={slot} accessibilityState={{ checked: isSelected }} style={{ backgroundColor: isSelected ? DS.lime : DS.surfaceHigh, paddingHorizontal: 16, paddingVertical: 12, borderRadius: radiusScale.md, borderWidth: 1, borderColor: isSelected ? DS.lime : DS.border }}>
                    <Text style={{ fontSize: type.callout.fontSize, fontWeight: '700', color: isSelected ? DS.bg : DS.textPrimary }}>{slot}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Button label="Request booking" fullWidth loading={submittingBooking} onPress={submitBooking} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const makeStyles = (DS, P) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  scrollContainer: { flex: 1 },
  
  stickyHeader: { position: 'absolute', top: 0, left: 0, right: 0, height: Platform.OS === 'ios' ? 100 : 80, paddingTop: Platform.OS === 'ios' ? 50 : 20, backgroundColor: DS.surfaceHigh, zIndex: 10, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: DS.faint },
  stickyTitle: { color: DS.textPrimary, fontSize: typeScale.headline.fontSize, fontWeight: '700' },
  
  imageContainer: { height: HEADER_HEIGHT, width: '100%', position: 'relative' },
  coverImage: { width: SCREEN_WIDTH, height: HEADER_HEIGHT, resizeMode: 'cover' },
  
  pagination: { position: 'absolute', bottom: 30, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: radiusScale.full, backgroundColor: DS.white, opacity: 0.4, marginHorizontal: 4 },
  activeDot: { backgroundColor: DS.white, opacity: 1, width: 24 },
  
  backButton: { position: 'absolute', top: Platform.OS === 'ios' ? 50 : 20, left: 16, width: 44, height: 44, borderRadius: radiusScale.full, backgroundColor: DS.overlay, justifyContent: 'center', alignItems: 'center', zIndex: 11 },
  shareButton: { position: 'absolute', top: Platform.OS === 'ios' ? 50 : 20, right: 16, width: 44, height: 44, borderRadius: radiusScale.full, backgroundColor: DS.overlay, justifyContent: 'center', alignItems: 'center', zIndex: 11 },
  
  content: { padding: 20, backgroundColor: DS.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, marginTop: -24 },
  
  title: { fontSize: type.title2.fontSize, fontWeight: '800', color: DS.textPrimary, marginBottom: 4 },
  subtitle: { fontSize: type.subhead.fontSize, color: DS.textMuted, fontWeight: '500' },
  trustRow: {
    flexDirection: 'row', alignItems: 'center', marginTop: 12,
    paddingVertical: 8, paddingHorizontal: 10, borderRadius: radiusScale.md,
    backgroundColor: DS.surface, borderWidth: 1, borderColor: DS.faint,
  },
  trustRowOn: { backgroundColor: DS.lime + '12', borderColor: DS.lime + '55' },
  trustText: { flex: 1, marginLeft: 8, fontSize: type.caption.fontSize, fontWeight: '700', color: DS.textMuted },

  section: { paddingVertical: 8 },
  sectionTitle: { fontSize: type.headline.fontSize, fontWeight: '700', color: DS.textPrimary },
  paragraph: { fontSize: type.subhead.fontSize, color: DS.textPrimary, lineHeight: 22 },
  
  divider: { height: 1, backgroundColor: DS.faint, marginVertical: 20 },

  pillBtn: { backgroundColor: DS.surfaceHigh, paddingHorizontal: 20, paddingVertical: 10, borderRadius: radiusScale.xxl, borderWidth: 1, borderColor: DS.faint, alignItems: 'center', justifyContent: 'center' },
  pillBtnText: { color: DS.textPrimary, fontSize: type.callout.fontSize, fontWeight: '700' },

  infoChip: { backgroundColor: DS.surfaceHigh, paddingHorizontal: 16, paddingVertical: 10, borderRadius: radiusScale.md },
  infoChipText: { color: DS.textPrimary, fontSize: type.callout.fontSize, fontWeight: '600' },

  bottomBar: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: DS.surface, borderTopWidth: 1, borderTopColor: DS.faint, flexDirection: 'row', alignItems: 'center', padding: 16, paddingBottom: Platform.OS === 'ios' ? 32 : 16 },
  priceCol: { flex: 1 },
  priceLabel: { color: DS.textMuted, fontSize: type.caption.fontSize, fontWeight: '600', marginBottom: 2 },
  priceVal: { color: DS.textPrimary, fontSize: type.title3.fontSize, fontWeight: '800' },
  priceUnit: { color: DS.textMuted, fontSize: type.callout.fontSize, fontWeight: '500' },
  
  bookBtn: { backgroundColor: DS.lime, paddingHorizontal: 32, paddingVertical: 16, borderRadius: radiusScale.lg },
  bookBtnText: { color: DS.bg, fontSize: type.body.fontSize, fontWeight: '700' }
});

import { useTheme, useThemedStyles } from "../theme/ThemeContext"; // CricketFeedScreen — the cricket landing page.
// An Instagram-style feed of posts shared by players on the app (like /
// comment / share), preceded by a horizontally-scrolled "From Your Circle"
// rail: recent matches of teams the user played for, or friends' teams.
//
// Dark "Kinetic Athlete" palette, consistent with the rest of MainApp.
// Data is mock — wire posts/matches to real sources when available.

import { useState, useRef, useCallback, useEffect } from 'react';
import { liveFirst } from '../utils/liveFirst';
import { useFocusEffect } from '@react-navigation/native';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, FlatList,
  StatusBar, Dimensions, Animated, Modal, TextInput, Share, RefreshControl,
  KeyboardAvoidingView, Platform, ActivityIndicator, Image } from
'react-native';
import { Alert } from 'react-native';
import { pickAndUploadImage } from '../utils/imageUpload';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import legendsApi from '../services/LegendsApi';
import { FeedPoll, PollOptionsEditor, pollAnswers } from './FeedPoll';
import { haptic } from '../utils/haptics';
import { showToast } from './Toast';
import { useCurrentUser } from '../utils/currentUser';
import BrandLogo, { BRAND_NAME, BRAND_TAGLINE } from './BrandLogo';
import AppHeader from './AppHeader';
import HexAvatar from './HexAvatar';
import { useHideTabBarOnScroll, useTabBarClearance } from './AutoHideTabBar';
import { splitScore } from '../screens/MyMatchesScreen';
import { getSelectedSport } from '../utils/selectedSport';
import { getSport } from '../sports';
import { sportColor } from '../sports/colors';
import { teamNamePairStyle } from '../utils/teamNameSize';
import { prefetchRatios } from '../utils/imageRatio';
import { AppImage, Button, Sheet, Skeleton } from './ui';
import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import EmptyState from './EmptyState';

import { fmtNumber } from '../utils/format';
import { type as typeScale, radius as radiusScale, fixed } from '../theme/tokens';

// Above the type scale (display is 44) on purpose: the stat hero numeral.
const BIG_NUMERAL = 56;

// Module scope, not inside the skeleton's render body. Declared there it was a
// new component type every render, so React remounted every bar instead of
// updating it — which restarts the shimmer, so the one continuous sweep this
// is meant to be was stuttering back to the start.
const Bar = ({ w, h, r = 6, mt = 0, DS, opacity }) => (
  <Animated.View style={{ width: w, height: h, borderRadius: r, backgroundColor: DS.surfaceHigh, opacity, marginTop: mt }} />
);

const SW = Dimensions.get('window').width;
const CARD_GAP = 12;
// Carousel card width — leave ~44px of the screen on each side so the previous
// and next match peek in a cover-flow style (centre card shown in full).
const MATCH_CARD_W = Math.round(SW - 90);

// Parse a cricket score string like "217/4 (11.0)" → { runs, wkts, overs }.
const parseScore = (s) => {
  if (!s || typeof s !== 'string') return { runs: null, wkts: null, overs: null };
  const m = s.match(/(\d+)\s*\/?\s*(\d+)?\s*(?:\(([\d.]+)\))?/);
  if (!m) return { runs: null, wkts: null, overs: null };
  return { runs: m[1] != null ? +m[1] : null, wkts: m[2] != null ? +m[2] : null, overs: m[3] != null ? +m[3] : null };
};

// ── helpers (map real API data → the feed's render shapes) ──────────────────
const sideName = (t) => (typeof t === 'object' ? (t?.name || 'Team') : String(t || 'Team'));
const initials = (n) => n.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
// Single-accent: every avatar uses the deep green (white initials read on it in
// both light and dark). Was a per-name rainbow palette.
// Avatar fill for posts and comments: computed in data mapping, outside any
// theme hook, so a fixed deep green (white initials read on it in every theme).
// The milestone card is a fixed dark-green hero (its text is onDark) in every theme.
const MILESTONE_BG = '#13351f'; // ui-guard: allow (fixed hero card)
const colorFor = () => '#0a5227'; // ui-guard: allow (avatar fill set in data mapping, no theme in scope)
// One size for every icon in a post's action row. They were 26 / 24 / 25.
const ACTION_ICON = 24;

// Age cut-off for the "From Your Circle" rail, in days.
const RECENT_MATCH_WINDOW_DAYS = 30;

const timeAgo = (iso) => {
  if (!iso) return '';
  const sec = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  for (const [label, s] of [['y', 31536000], ['mo', 2592000], ['d', 86400], ['h', 3600], ['m', 60]])
    if (sec >= s) return `${Math.floor(sec / s)}${label} ago`;
  return 'just now';
};

// The shape <PostCard> renders. The API returns a post flat (authorName,
// authorAvatar, text, mediaUrl); PostCard wants a nested `author` and a few
// derived fields. Module-level and exported so every feed that mounts a
// PostCard maps through the SAME function — HomeScreen rendered the raw API
// object straight into PostCard and blanked the screen on post.author.initial.
export const mapPost = (po) => ({
  id: po.id,
  author: {
    name: po.authorName || 'Player',
    handle: '@' + (po.authorName || 'player').toLowerCase().replace(/\s+/g, '_'),
    team: po.team || '',
    color: colorFor(po.authorName),
    initial: (po.authorName || 'P').charAt(0).toUpperCase(),
    avatar: po.authorAvatar || null,
    verified: false,
  },
  time: timeAgo(po.createdAt),
  // A poll is decided by the server's postType AND real options — a post that
  // only claims to be one draws as text rather than as an empty card.
  kind: po.postType === 'poll' && Array.isArray(po.poll?.options) ? 'poll' : (po.mediaUrl ? 'photo' : 'text'),
  poll: po.postType === 'poll' ? po.poll || null : null,
  tally: po.tally || null,
  media: po.mediaUrl || null,
  caption: po.text || '',
  likedBy: null,
  likes: po.likes || 0,
  liked: !!po.liked,   // authoritative per-user state from the server (persists across app restarts)
  saved: !!po.saved,   // same: annotated per-caller by GET /posts
  authorPlayerId: po.authorPlayerId || null,   // resolved server-side; null when the author has no player
  // Whose post this is, decided server-side. The card has no idea who is
  // logged in, and comparing ids in three list screens would be three chances
  // to get it wrong.
  mine: !!po.mine,
  comments: [],
  commentCount: po.commentCount || 0,
});


// "X need 45 off 30 balls" for a live 2nd-innings chase. Derived purely from
// fields the /circle API already returns (score strings + toss + currentInnings):
//   • who batted first = toss winner if they chose bat, else the other team
//   • target           = first team's runs + 1 (from their score string)
//   • need / balls left = from the chasing team's score string + total overs
// Returns null for 1st innings, finished chases, or missing toss data.
const chaseLine = (m) => {
  if (String(m.status) !== 'live' || (m.currentInnings || 1) < 2) return null;
  // Super Over innings are numbered from 101. The card's scores are the
  // match's own (level), so a chase line from them would read "need 1".
  if ((m.currentInnings || 0) > 100) return 'Scores level · Super Over in progress';
  if (!m.tossWinnerId || !m.team1Id || !m.team2Id) return null;
  const other = (id) => (id === m.team1Id ? m.team2Id : m.team1Id);
  const firstId = m.tossDecision === 'bat' ? m.tossWinnerId : other(m.tossWinnerId);
  const chaseId = other(firstId);
  const first = parseScore(firstId === m.team1Id ? m.score1 : m.score2);
  const chase = parseScore(chaseId === m.team1Id ? m.score1 : m.score2);
  if (first.runs == null) return null;
  const need = Math.max(0, first.runs + 1 - (chase.runs || 0));
  if (need <= 0) return null;
  // Overs are "O.B" notation (10.3 = 10 overs, 3 balls) → total balls bowled.
  const ov = chase.overs || 0;
  const whole = Math.floor(ov);
  const ballsBowled = whole * 6 + Math.round((ov - whole) * 10);
  const ballsLeft = Math.max(0, (m.overs || 20) * 6 - ballsBowled);
  if (ballsLeft <= 0) return null;
  const chaseName = sideName(chaseId === m.team1Id ? m.team1 : m.team2);
  return `${chaseName} need ${need} off ${ballsLeft} ball${ballsLeft !== 1 ? 's' : ''}`;
};













// ── Shimmer Skeleton ────────────────────────────────────────────────────────
export function FeedSkeleton({ DS }) {
  const shimmer = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(shimmer, { toValue: 1, duration: 1000, useNativeDriver: true }),
        Animated.timing(shimmer, { toValue: 0, duration: 1000, useNativeDriver: true }),
      ])
    ).start();
  }, [shimmer]);
  const opacity = shimmer.interpolate({ inputRange: [0, 1], outputRange: [0.3, 0.7] });
  return (
    <View style={{ paddingHorizontal: 14, paddingTop: 16, gap: 20 }}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ backgroundColor: DS.surface, borderRadius: radiusScale.lg, padding: 14, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            {/* Circle — matches the round person avatar it swaps in for. */}
            <Animated.View style={{ opacity }}>
              <HexAvatar round size={42} color={DS.surfaceHigh} />
            </Animated.View>
            <View style={{ flex: 1, gap: 6 }}>
              <Bar DS={DS} opacity={opacity} w={120} h={12} />
              <Bar DS={DS} opacity={opacity} w={80} h={10} />
            </View>
          </View>
          <Bar DS={DS} opacity={opacity} w="100%" h={200} r={12} mt={4} />
          <View style={{ flexDirection: 'row', gap: 16, marginTop: 4 }}>
            <Bar DS={DS} opacity={opacity} w={26} h={26} r={13} />
            <Bar DS={DS} opacity={opacity} w={26} h={26} r={13} />
            <Bar DS={DS} opacity={opacity} w={26} h={26} r={13} />
          </View>
          <Bar DS={DS} opacity={opacity} w={140} h={12} mt={2} />
          <Bar DS={DS} opacity={opacity} w="90%" h={12} />
        </View>
      ))}
    </View>
  );
}

// ── Small building blocks ───────────────────────────────────────────────────
// This is a PERSON avatar (post author) → a circle. People read as circles in
// mobile UI and photos crop cleanly into them; hexagons are reserved for teams
// and emblems. The `ring` is an accent circle sitting behind a slightly smaller
// one — the 2px it peeks out reads as an outline.
function Avatar({ initial, color, size = 40, ring = false, uri = null }) {const DS = useTheme().colors;
  const inner = size - (ring ? 4 : 0);
  const face = (
    <HexAvatar round size={inner} color={color} uri={uri || undefined}>
      <Text style={{ color: DS.white, fontWeight: '800', fontSize: inner * 0.4 }}>{initial}</Text>
    </HexAvatar>
  );
  if (!ring) return face;
  return <HexAvatar round size={size} color={DS.lime}>{face}</HexAvatar>;
}

const LiveDot = () => {
  const { colors: DS } = useTheme();
  const anim = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 0.3, duration: 800, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 1, duration: 800, useNativeDriver: true })
      ])
    ).start();
  }, [anim]);
  return <Animated.View style={{ width: 7, height: 7, borderRadius: radiusScale.full, backgroundColor: DS.live, opacity: anim }} />;
};

// Full match card for the "From Your Circle" snap carousel — mirrors the design:
// LIVE (score, overs/RR, radium progress bar, LIVE SCORECARD) · FINAL (result
// banner, VIEW SUMMARY) · UPCOMING (VS, when, START/VIEW).
function CircleMatchCard({ match, onPress }) {
  const { colors: DS, isDark } = useTheme();
  const c = useThemedStyles(makeC);
  const { live } = match;
  const completed = match.status === 'completed';

  const pa = parseScore(match.a.score);
  const pb = parseScore(match.b.score);
  const batting = pa.overs != null ? pa : pb.overs != null ? pb : null;
  const rr = batting && batting.overs > 0 ? (batting.runs / batting.overs) : null;
  const progress = batting && match.overs ? Math.min(batting.overs / match.overs, 1) : 0;
  // Just the format. It used to append " LEAGUE" to every match, so a friendly
  // between two pickup sides read as a league fixture — matches carry no
  // tournament link to justify it. Custom says how long it is instead.
  const mt = String(match.matchType || 'T20');
  const league = /^custom$/i.test(mt) && match.overs ? `${match.overs} OVERS` : mt.toUpperCase();

  // Both sides share one size, taken from the longer name, so a card never
  // shows one team's name visibly smaller than its opponent's.
  const nameFit = teamNamePairStyle(match.a.name, match.b.name);

  // A render FUNCTION, not a component. Declared as a component inside this
  // render body it was a new type on every render, so React remounted its
  // whole subtree instead of updating it. Hoisting would mean threading the
  // half-dozen values it closes over through props; calling it inlines the
  // markup into this render instead, where there is no component identity to
  // churn and nothing to thread.
  const team = ({ t, muted }) => {
    const { main, ov } = splitScore(t.score, match.overs);
    return (
      <View style={c.team}>
        <HexAvatar size={40} color={t.color}>
          <Text style={c.teamAvatarTxt}>{t.short}</Text>
        </HexAvatar>
        <Text style={[c.teamName, nameFit]} numberOfLines={1}
          adjustsFontSizeToFit minimumFontScale={0.8}>{t.name}</Text>
        <Text style={[c.teamScore, muted && c.teamScoreMuted]}>
          {main}{ov ? <Text style={[c.teamScoreOvers, muted && c.teamScoreMuted]}> {ov}</Text> : null}
        </Text>
      </View>
    );
  };

  const content = (
    <TouchableOpacity accessibilityRole="button" activeOpacity={0.9} style={[c.card, (live || match.status === 'break') && c.cardLive, { minHeight: 208, justifyContent: 'space-between' }]} onPress={onPress}>
      <View>
        {/* header row */}
        <View style={c.head}>
          {live || match.status === 'break' ? (
            <View style={c.liveRow}>
              <LiveDot />
              <Text style={c.liveTxt}>{match.status === 'break' ? 'INNINGS BREAK' : 'LIVE NOW'}</Text>
            </View>
          ) : (
            <Text style={c.statusTxt}>{completed ? 'FINAL RESULT' : 'UPCOMING'}</Text>
          )}
          <View style={[c.leaguePill, c.leaguePillLive]}>
            <Text style={[c.leaguePillTxt, c.leaguePillTxtLive]}>{league}</Text>
          </View>
        </View>

        {/* teams */}
        <View style={c.teamsRow}>
          {team({ t: match.a, muted: !pa.runs && !live })}
          {live ? <View style={c.teamDivider} /> : <Text style={c.vs}>VS</Text>}
          {team({ t: match.b, muted: !pb.runs })}
        </View>

        {/* Always render this row (empty when there's no chase) so a 2nd-innings
            card with a chase line and a 1st-innings/RESUME card without one are
            the SAME height — otherwise the chase line made some rail cards taller
            than others. */}
        <View style={c.chaseRow}>
          {match.chase ? (
            <>
              <Icon name="target" size={11} color={DS.coral} />
              <Text style={c.chaseLine} numberOfLines={1}>{match.chase}</Text>
            </>
          ) : completed && match.result ? (
            // The result lives in this always-reserved row (not a separate banner
            // below the button) so a FINAL card is the SAME height as a live one.
            <>
              <Icon name="trophy" size={11} color={DS.success} />
              <Text style={[c.chaseLine, c.resultLine]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{match.result}</Text>
            </>
          ) : null}
        </View>
      </View>

      <View style={{ justifyContent: 'flex-end' }}>

        {live || match.status === 'break' ? (
          // Dropped the overs + run-rate meta row and the progress bar — the
          // scores already carry the state, and losing them lets the card sit
          // compact with the CTA straight under the teams.
          <View style={c.primaryBtn}>
            <Icon name="chart-box" size={16} color={DS.onLime} />
            <Text style={c.primaryBtnTxt}>{match.isScorer ? 'RESUME' : 'LIVE SCORECARD'}</Text>
          </View>
        ) : completed ? (
          // Result now shows in the chaseRow above, so the bottom is a single
          // button — same footprint as every other state, no extra height.
          <View style={c.primaryBtn}>
            <Text style={c.primaryBtnTxt}>VIEW SUMMARY</Text>
          </View>
        ) : (
          <View style={c.primaryBtn}>
            <Text style={c.primaryBtnTxt}>{match.isScorer ? 'START MATCH' : 'NOTIFY ME'}</Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );

  return content;
}

// Highlight card — renders an ActivityFeed item (milestone or match result)
// from its JSONB payload, with the idempotent like toggle.
function HighlightCard({ item, onLike, onOpen }) {const DS = useTheme().colors;const h = useThemedStyles(makeH);
  const pl = item.payload || {};
  const isMilestone = item.type === 'milestone';
  return (
    <TouchableOpacity accessibilityRole="button" activeOpacity={0.85} style={h.card} onPress={onOpen}>
      <View style={[h.badge, { backgroundColor: DS.lime + '22' }]}>
        <Icon name={isMilestone ? 'trophy-variant' : 'scoreboard-outline'} size={16} color={DS.lime} />
        <Text style={[h.badgeTxt, { color: DS.lime }]}>
          {isMilestone ? 'MILESTONE' : 'RESULT'}
        </Text>
      </View>
      {isMilestone ? (
        <>
          <Text style={h.title} numberOfLines={2}>{pl.title}</Text>
          <Text style={h.sub} numberOfLines={1}>{pl.player?.name} · {pl.stat}</Text>
        </>
      ) : (
        <>
          <Text style={h.title} numberOfLines={1}>{(pl.teams || []).join('  v  ')}</Text>
          <Text style={h.score} numberOfLines={1}>{pl.score1} — {pl.score2}</Text>
          <Text style={h.sub} numberOfLines={1}>{pl.result}</Text>
        </>
      )}
      <TouchableOpacity accessibilityRole="button" style={h.likeRow} hitSlop={8} onPress={() => onLike(item.id)} activeOpacity={0.7}>
        <Icon name={item.liked ? 'heart' : 'heart-outline'} size={16} color={item.liked ? DS.live : DS.textMuted} />
        <Text style={h.likeTxt}>{item.likes || 0}</Text>
      </TouchableOpacity>
    </TouchableOpacity>);

}

// Feed photo — the photo's own shape (measured ahead by prefetchRatios, so it
// doesn't jump in as you scroll), clamped between 4:5 portrait and 1.91:1
// landscape so neither extreme takes over the feed. A placeholder holds the
// space and the photo fades in (ui/AppImage).
function FeedPhoto({ uri }) {
  return <AppImage uri={uri} autoRatio={[0.8, 1.91]} accessibilityLabel="Post photo" />;
}

function PostMedia({ kind, media }) {const DS = useTheme().colors;const c = useThemedStyles(makeC);const m = useThemedStyles(makeM);
  if (!media) return null;   // real text posts carry no rich media
  // Real uploaded photo (blob URL string) — size to the image's real aspect ratio
  // so it's shown in FULL (no top/bottom crop), capped so a very tall photo doesn't
  // dominate the feed.
  if (kind === 'photo' && typeof media === 'string') {
    return <FeedPhoto uri={media} styles={m} />;
  }
  if (kind === 'milestone') {
    return (
      <View style={[m.wrap, { backgroundColor: MILESTONE_BG }]}>
        <View style={m.glow} />
        <Text style={[m.smallLabel, { color: DS.onDarkDim }]}>{media.sub}</Text>
        <View style={m.bigRow}>
          <Text style={[m.bigNum, { color: DS.onDark }]}>{media.value}</Text>
          <Text style={m.bigBalls}>({media.balls})</Text>
        </View>
        <View style={m.metaRow}>
          <Icon name={media.icon} size={14} color={DS.lime} />
          <Text style={[m.metaTxt, { color: DS.onDarkDim }]}>{media.meta}</Text>
        </View>
      </View>);

  }
  if (kind === 'result') {
    return (
      <View style={[m.wrap, { backgroundColor: DS.surfaceHigh }]}>
        <Text style={[m.smallLabel, { color: DS.lime }]}>{media.title}</Text>
        <View style={m.resultTeams}>
          {[media.a, media.b].map((t, i) =>
          <View key={i} style={m.resultTeam}>
              <View style={[c.teamBadge, { backgroundColor: t.color, width: 40, height: 40, borderRadius: radiusScale.md }]}>
                <Text style={[c.teamBadgeTxt, { fontSize: typeScale.callout.fontSize }]}>{t.short}</Text>
              </View>
              <Text style={m.resultScore}>{t.score}</Text>
              <Text numberOfLines={1} style={m.resultName}>{t.name}</Text>
            </View>
          )}
          <Text style={m.vs}>VS</Text>
        </View>
        <Text style={m.metaTxt}>{media.meta}</Text>
      </View>);

  }
  // photo / generic highlight
  return (
    <View style={[m.wrap, { backgroundColor: (media.tint || DS.surfaceHigh) + '26', alignItems: 'center' }]}>
      <View style={[m.photoIcon, { backgroundColor: (media.tint || DS.lime) + '33' }]}>
        <Icon name={media.icon} size={40} color={media.tint || DS.lime} />
      </View>
      <Text style={[m.smallLabel, { marginTop: 12 }]}>{media.label}</Text>
      <Text style={m.metaTxt}>{media.sub}</Text>
    </View>);
}

export function PostCard({ post, onLike, onShare, onComment, onSave, onAuthor, onDelete }) {const DS = useTheme().colors;const p = useThemedStyles(makeP);
  const popRef = useRef(new Animated.Value(1)).current;
  const heartOverlay = useRef(new Animated.Value(0)).current;
  const lastTap = useRef(0);

  const handleLike = () => {
    onLike(post.id);
    if (!post.liked) {
      popRef.setValue(0.6);
      Animated.spring(popRef, { toValue: 1, friction: 4, tension: 140, useNativeDriver: true }).start();
    }
  };

  // Instagram-style double-tap heart
  const handleDoubleTap = () => {
    const now = Date.now();
    if (now - lastTap.current < 300) {
      if (!post.liked) onLike(post.id);
      haptic.impact();
      heartOverlay.setValue(0);
      Animated.sequence([
        Animated.spring(heartOverlay, { toValue: 1, friction: 4, tension: 120, useNativeDriver: true }),
        Animated.delay(600),
        Animated.timing(heartOverlay, { toValue: 0, duration: 300, useNativeDriver: true }),
      ]).start();
    }
    lastTap.current = now;
  };

  // The bookmark used to be a useState(false) with a toast: it flipped the icon,
  // said "Saved", persisted nothing and reset on the next remount. It is now the
  // server's answer, carried on the post and toggled by the owner of the list.
  const saved = !!post.saved;
  const toggleSave = () => {
    haptic.tick();
    onSave?.(post);
  };

  // The post menu is a themed sheet, not Alert.alert.
  //
  // As an Alert it was a white dialog in a dark app; Android reversed the
  // buttons, so the order read Report, Delete, Share; and `style:'destructive'`
  // is iOS-only, so the one item that deletes something was the same colour as
  // the one that shares it. None of that is fixable from inside an Alert.
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const openMenu = () => setMenuOpen(true);

  return (
    <View style={p.card}>
      {/* header */}
      <View style={p.header}>
        {/* Avatar and name open the author's profile — where you can follow them.
            Only when the author actually has a player: a guest post has nobody
            to open, and a dead tap is worse than none. */}
        <TouchableOpacity accessibilityRole="button"
          onPress={() => post.authorPlayerId && onAuthor?.(post)}
          disabled={!post.authorPlayerId || !onAuthor}
          activeOpacity={0.7}
          style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
        <Avatar initial={post.author.initial} color={post.author.color} size={42} ring uri={post.author.avatar} />
        <View style={{ flex: 1, marginLeft: 10 }}>
          <View style={p.nameRow}>
            <Text style={p.name}>{post.author.name}</Text>
            {post.author.verified && <Icon name="check-decagram" size={14} color={DS.lime} style={{ marginLeft: 4 }} />}
          </View>
          <Text style={p.sub}>{post.author.team} · {post.time}</Text>
        </View>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="More options" hitSlop={8} onPress={openMenu}>
          <Icon name="dots-horizontal" size={22} color={DS.textMuted} />
        </TouchableOpacity>
      </View>

      {/* media with double-tap heart overlay */}
      {/* A touchable is one screen-reader element by default; around a poll it
          hid the answer buttons inside it. Only photos/video read as one item. */}
      <TouchableOpacity accessibilityRole="button" activeOpacity={1} onPress={handleDoubleTap}
        accessible={post.kind !== 'poll'}
        accessibilityLabel={post.kind === 'poll' ? undefined : (post.kind === 'video' ? 'Post video' : 'Post photo')}>
        {post.kind === 'poll' ? <FeedPoll post={post} /> : <PostMedia kind={post.kind} media={post.media} />}
        <Animated.View pointerEvents="none" style={{
          position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
          alignItems: 'center', justifyContent: 'center',
          opacity: heartOverlay,
          transform: [
            { scale: heartOverlay.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1.2] }) },
            { rotate: heartOverlay.interpolate({ inputRange: [0, 1], outputRange: ['-15deg', '0deg'] }) }
          ],
        }}>
          <Icon name="heart" size={90} color={DS.white} style={{ textShadowColor: fixed.blackA(0.4), textShadowOffset: {width: 0, height: 4}, textShadowRadius: 15 }} />
        </Animated.View>
      </TouchableOpacity>

      {/* actions */}
      <View style={p.actionWrap}>
        <View style={p.actions}>
          {/* One size and one layout box for all three. They were 26 / 24 / 25
              with the comment icon alone wrapped in an extra row View, so the
              three sat on slightly different baselines and the bubble read as
              a different weight to the heart beside it. */}
          <TouchableOpacity onPress={handleLike} hitSlop={8} style={p.actionBtn} activeOpacity={0.7}
            accessibilityRole="button" accessibilityLabel={post.liked ? 'Unlike' : 'Like'} accessibilityState={{ selected: !!post.liked }}>
            <Animated.View style={{ transform: [{ scale: popRef }] }}>
              <Icon name={post.liked ? 'heart' : 'heart-outline'} size={ACTION_ICON} color={post.liked ? DS.live : DS.textPrimary} />
            </Animated.View>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" onPress={() => onComment(post)} hitSlop={8} style={p.actionBtn} activeOpacity={0.7}>
            <Icon name="comment-outline" size={ACTION_ICON} color={DS.textPrimary} />
            {(post.commentCount || 0) > 0 && <Text style={p.actionCount}>{post.commentCount}</Text>}
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Share" onPress={() => onShare(post)} hitSlop={8} style={p.actionBtn} activeOpacity={0.7}>
            <Icon name="share-outline" size={ACTION_ICON} color={DS.textPrimary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Save" hitSlop={8} activeOpacity={0.7} onPress={toggleSave} style={p.actionBtn}>
            <Icon name={saved ? 'bookmark' : 'bookmark-outline'} size={ACTION_ICON} color={saved ? DS.lime : DS.textPrimary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Likes. This line carried its own small red heart, which landed directly
          beneath the red heart in the action row — two hearts stacked a few
          pixels apart, reading as one clustered blob. The button above already
          says whether YOU liked it; this line only has to say how many did. */}
      {post.likes > 0 &&
        <View style={p.likesRow}>
          <Text style={p.likes}>
            {post.likedBy
              ? <>Liked by <Text style={p.bold}>{post.likedBy}</Text> and <Text style={p.bold}>{fmtNumber(post.likes - 1)} others</Text></>
              : <Text style={p.bold}>{fmtNumber(post.likes)} {post.likes === 1 ? 'like' : 'likes'}</Text>}
          </Text>
        </View>
      }

      {/* caption — a poll's question is drawn in the poll itself */}
      {post.kind !== 'poll' && (
      <Text style={p.caption}>
        <Text style={p.bold}>{post.author.handle.replace('@', '')} </Text>
        {post.caption}
      </Text>
      )}

      {/* comments preview */}
      {(post.commentCount || post.comments.length) > 0 &&
      <TouchableOpacity accessibilityRole="button" onPress={() => onComment(post)} activeOpacity={0.7} style={p.commentsBtn}>
          <Icon name="comment-text-outline" size={14} color={DS.textMuted} style={{ marginRight: 5 }} />
          <Text style={p.viewComments}>{(post.commentCount || post.comments.length) === 1 ? 'View 1 comment' : `View all ${fmtNumber(post.commentCount || post.comments.length)} comments`}</Text>
        </TouchableOpacity>
      }

      {/* ── Post menu ── */}
      <Modal visible={menuOpen} transparent animationType="slide" onRequestClose={() => setMenuOpen(false)}>
        <TouchableOpacity accessible={false} style={p.sheetBackdrop} activeOpacity={1} onPress={() => setMenuOpen(false)}>
          <TouchableOpacity accessible={false} style={p.sheet} activeOpacity={1}>
            <View style={p.sheetHandle} />
            <Text style={p.sheetTitle}>{post.author.handle}</Text>

            <TouchableOpacity accessibilityRole="button" style={p.sheetRow} onPress={() => { setMenuOpen(false); onShare(post); }}>
              <Icon name="share-variant" size={19} color={DS.textVariant} />
              <Text style={p.sheetRowText}>Share post</Text>
            </TouchableOpacity>

            {/* Your own post only. Offering it on someone else's would be a
                button that can only fail — the server checks authorship
                regardless of what the menu shows. */}
            {!!onDelete && !!post.mine && (
              <TouchableOpacity accessibilityRole="button" style={p.sheetRow} onPress={() => { setMenuOpen(false); setConfirmOpen(true); }}>
                <Icon name="trash-can-outline" size={19} color={DS.live} />
                <Text style={[p.sheetRowText, { color: DS.live }]}>Delete post</Text>
              </TouchableOpacity>
            )}

            {/* Not on your own post (delete it instead). It used to thank you and
                send nothing; now it reaches the admins. */}
            {!post.mine && (
            <TouchableOpacity accessibilityRole="button" style={p.sheetRow}
              onPress={async () => {
                setMenuOpen(false);
                const r = await legendsApi.reportPost(post.id);
                if (r.success) showToast(r.already ? 'You\'ve already reported this post.' : 'Reported. Our team will review it.', 'success');
                else showToast(r.status === 404 ? 'Reporting isn\'t available yet. Please try again later.' : (r.error || 'Couldn\'t report the post'), 'error');
              }}>
              <Icon name="flag-outline" size={19} color={DS.textVariant} />
              <Text style={p.sheetRowText}>Report post</Text>
            </TouchableOpacity>
            )}

            <TouchableOpacity accessibilityRole="button" style={p.sheetCancel} onPress={() => setMenuOpen(false)}>
              <Text style={p.sheetCancelText}>Cancel</Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* ── Delete confirmation ── */}
      <Modal visible={confirmOpen} transparent animationType="fade" onRequestClose={() => setConfirmOpen(false)}>
        <View style={p.sheetBackdropCentre}>
          <View style={p.confirmCard}>
            <View style={p.confirmIconRing}>
              <Icon name="trash-can-outline" size={24} color={DS.live} />
            </View>
            <Text style={p.confirmTitle}>Delete this post?</Text>

            {/* WHICH post. The dialog described the action and not the thing —
                fine with one post, a blind confirm with six. The thumbnail and
                the first line of the caption are how you recognise your own
                post at a glance. */}
            <View style={p.confirmPreview}>
              {post.media
                ? <Image source={{ uri: post.media }} style={p.confirmThumb} />
                : <View style={[p.confirmThumb, p.confirmThumbText]}>
                    <Icon name="format-quote-close" size={18} color={DS.textMuted} />
                  </View>}
              <View style={{ flex: 1 }}>
                <Text style={p.confirmCaption} numberOfLines={2}>
                  {post.caption?.trim() || 'Photo'}
                </Text>
                <Text style={p.confirmMeta}>{post.time}</Text>
              </View>
            </View>

            {/* What goes with it, counted rather than described: "along with its
                likes and comments" is also true of a post that has neither. */}
            <Text style={p.confirmBody}>
              {[
                post.likes ? `${post.likes} like${post.likes === 1 ? '' : 's'}` : null,
                post.commentCount ? `${post.commentCount} comment${post.commentCount === 1 ? '' : 's'}` : null,
              ].filter(Boolean).join(' · ') || 'No likes or comments yet'}
              {'\n'}Removed for everyone. This cannot be undone.
            </Text>
            <View style={p.confirmRow}>
              <TouchableOpacity accessibilityRole="button" style={p.confirmCancel} onPress={() => setConfirmOpen(false)}>
                <Text style={p.confirmCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" style={p.confirmDelete}
                onPress={() => { setConfirmOpen(false); onDelete(post); }}>
                <Text style={p.confirmDeleteText}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>);

}

// ── Comment Row with likeable heart ─────────────────────────────────────────
function CommentRow({ item, DS, cm }) {
  const [liked, setLiked] = useState(false);
  const [likes, setLikes] = useState(item.likes || 0);
  const scaleRef = useRef(new Animated.Value(1)).current;

  const toggleLike = () => {
    haptic.tick();
    const next = !liked;
    setLiked(next);
    setLikes((v) => v + (next ? 1 : -1));
    if (next) {
      scaleRef.setValue(0.5);
      Animated.spring(scaleRef, { toValue: 1, friction: 4, tension: 140, useNativeDriver: true }).start();
    }
  };

  return (
    <View style={cm.commentRow}>
      <Avatar initial={item.user[0].toUpperCase()} color={item.color || DS.surfaceHighest} size={34} />
      <View style={{ flex: 1, marginLeft: 10 }}>
        <Text style={cm.commentUser}>{item.user}</Text>
        <Text style={cm.commentTxt}>{item.text}</Text>
        {likes > 0 && <Text style={{ color: DS.textMuted, fontSize: typeScale.micro.fontSize, marginTop: 3, fontWeight: '600' }}>{likes} {likes === 1 ? 'like' : 'likes'}</Text>}
      </View>
      <TouchableOpacity hitSlop={12} onPress={toggleLike} activeOpacity={0.7}
        accessibilityRole="button" accessibilityLabel={liked ? 'Unlike comment' : 'Like comment'} accessibilityState={{ selected: !!liked }}>
        <Animated.View style={{ transform: [{ scale: scaleRef }] }}>
          <Icon name={liked ? 'heart' : 'heart-outline'} size={18} color={liked ? DS.live : DS.textMuted} />
        </Animated.View>
      </TouchableOpacity>

    </View>
  );
}

// ── Comments bottom sheet ───────────────────────────────────────────────────
export function CommentsSheet({ post, onClose, onAdd }) {const DS = useTheme().colors;const cm = useThemedStyles(makeCm);
  // On the shared Sheet (ui/Sheet): drag to dismiss, the theme's surface, and a
  // keyboard-aware input. Opened and closed by `post`, the way callers already
  // drive it; the last post stays rendered while the sheet slides away.
  const [text, setText] = useState('');
  const ref = useRef(null);
  const last = useRef(post);
  if (post) last.current = post;
  const open = !!post;
  useEffect(() => {
    if (open) ref.current?.present(); else ref.current?.dismiss();
  }, [open]);
  const p = post || last.current;
  const comments = p?.comments || [];
  const submit = () => {
    const t = text.trim();
    if (!t || !p) return;
    onAdd(p.id, t);
    setText('');
  };
  return (
    // A fixed height: the sheet sizes itself to its content, and a scrolling
    // list inside can't be measured (it opened with only the title on screen).
    <Sheet ref={ref} title="Comments" onDismiss={onClose} snapPoints={['60%']}
      subtitle={comments.length ? `${comments.length} comment${comments.length === 1 ? '' : 's'}` : undefined}
      footer={
        <View style={cm.inputRow}>
          <BottomSheetTextInput
            style={cm.input}
            placeholder="Add a comment…"
            placeholderTextColor={DS.textMuted}
            value={text}
            onChangeText={setText}
            onSubmitEditing={submit}
            returnKeyType="send"
            accessibilityLabel="Add a comment" />
          <Button label="Post" size="sm" disabled={!text.trim()} onPress={submit} />
        </View>
      }>
      <Sheet.Scroll style={{ flex: 1 }} keyboardShouldPersistTaps="handled">
        {comments.length
          ? comments.map((item) => <CommentRow key={item.id} item={item} DS={DS} cm={cm} />)
          : <Text style={cm.empty}>No comments yet. Be the first.</Text>}
      </Sheet.Scroll>
    </Sheet>);

}

// ── Screen ──────────────────────────────────────────────────────────────────
export default function CricketFeedScreen({ navigation, route }) {const { colors: DS, isDark } = useTheme();const s = useThemedStyles(makeS);const hideTabBar = useHideTabBarOnScroll();const tabClear = useTabBarClearance();
  const meUser = useCurrentUser();
  // This is the shared landing feed for EVERY match sport (rummy has its own
  // flow). It renders the selected sport, themed from the registry; cricket keeps
  // its exact routes/copy via the isCricket branch, everything else gets the
  // generic match-detail route and sport-named copy.
  const selectedSport = getSelectedSport().sport;
  const sportId = selectedSport?.id || 'cricket';
  const sportDef = getSport(sportId);
  const isCricket = sportId === 'cricket';
  const sportName = sportDef?.name || selectedSport?.name || 'Cricket';
  const sportIcon = sportDef?.icon || 'cricket';
  // Dark, white-text-safe ink for team hexes on match cards — the darkened
  // signature colour (cricket → #0a5227, unchanged).
  const hexInk = sportColor(sportId, false);
  const [posts, setPosts] = useState([]);
  const [matches, setMatches] = useState([]);
  const [activity, setActivity] = useState([]);   // ActivityFeed highlight cards
  const [loading, setLoading] = useState(true);
  // A failed fetch is not an empty feed. Per slice, and rows already on screen stay.
  const [loadErr, setLoadErr] = useState({ matches: false, posts: false });
  const [refreshing, setRefreshing] = useState(false);
  const [activePost, setActivePost] = useState(null);
  const [topBarH, setTopBarH] = useState(116);
  const [composeOpen, setComposeOpen] = useState(false);
  // Create sheet → Post lands here with `compose` set (a fresh value each time).
  // Open the composer once and clear the param, so coming back doesn't reopen it.
  const composeAsk = route?.params?.compose;
  useEffect(() => {
    if (!composeAsk) return;
    setComposeOpen(true);
    navigation.setParams({ compose: undefined });
  }, [composeAsk, navigation]);
  const [composeText, setComposeText] = useState('');
  const [composeImage, setComposeImage] = useState(null);
  // Poll mode turns the same sheet into "question + answers". The text box
  // becomes the question; a photo and a poll don't mix, so one clears the other.
  const [pollMode, setPollMode] = useState(false);
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [pollMulti, setPollMulti] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [posting, setPosting] = useState(false);
  const scrollX = useRef(new Animated.Value(0)).current;

  // Signatures of the last-applied server payloads. The 5s poll compares against
  // these and only re-renders the (heavy, animated) feed when data actually
  // changed — an unconditional setState every tick was re-rendering the whole
  // match rail + posts constantly and locking up low-end devices.
  const feedSig = useRef({ matches: '', activity: '', posts: '' });


  const mapMatch = useCallback((m) => ({
    id: m.id,
    status: m.status,
    tag: m.status === 'live' ? 'Live' : m.status === 'scheduled' ? 'Upcoming' : 'Match',
    live: m.status === 'live',
    // Only the assigned scorer gets the interactive scoring entry point; everyone
    // else (team members, followers) watches the live score, Cricbuzz/Cricinfo-style.
    // Server-authoritative flag from /circle — never derived from a cached local id.
    isScorer: !!m.isScorer,
    when: m.status === 'live' ? '' : timeAgo(m.createdAt),
    // Team hex is the sport's own dark ink (cricket resolves to the same #0a5227
    // it always used) so the match card reads as this sport, not always green.
    a: { name: sideName(m.team1), short: initials(sideName(m.team1)), color: hexInk, score: m.score1 ?? '—', overs: '' },
    b: { name: sideName(m.team2), short: initials(sideName(m.team2)), color: hexInk, score: m.score2 ?? '—', overs: '' },
    result: m.result || (m.status === 'completed' ? 'Completed' : m.status === 'live' ? 'In progress' : 'Tap to start'),
    // Chase line ("X need 45 off 30 balls") for the current (2nd) innings — the
    // toss is a static fact that belongs on the Scorecard's INFO tab only, not
    // repeated on every card; this is the thing that's actually live/useful here.
    chase: chaseLine(m),
    // raw fields needed to launch the toss → scoring flow for a scheduled match
    team1Id: m.team1Id, team2Id: m.team2Id,
    overs: m.overs, matchType: m.matchType,
  }), [hexInk]);

  const fetchFeed = useCallback(() => Promise.all([
    legendsApi.getCircleMatches({ sport: sportId }),
    legendsApi.getPosts({ sport: sportId }),
    legendsApi.getFeed({ sport: sportId, limit: 12 }),
  ]).then(([mr, pr, fr]) => {
    setLoadErr((e) => (e.matches === !mr?.success && e.posts === !pr?.success ? e : { matches: !mr?.success, posts: !pr?.success }));
    // How far back the rail looks. Only a LOWER bound, so scheduled matches in
    // the future always qualify — the rail is "current, recent and upcoming".
    // Was 7 days, which emptied the rail after a quiet week even when there was
    // a live match to show.
    const since = new Date();
    since.setDate(since.getDate() - RECENT_MATCH_WINDOW_DAYS);
    const recentMatches = (mr?.data || []).filter(m => {
      if (!m.date && !m.createdAt) return true;
      return new Date(m.date || m.createdAt) >= since;
    });
    // Only update each slice of state when its server payload actually changed,
    // so a no-op poll (the common case between balls/likes) doesn't re-render
    // the whole feed. Signatures capture just the display-affecting fields.
    const mSig = JSON.stringify(recentMatches.map(m => [m.id, m.score1, m.score2, m.status, m.result, m.currentInnings]));
    if (mSig !== feedSig.current.matches) { feedSig.current.matches = mSig; setMatches(liveFirst(recentMatches).map(mapMatch)); }

    const aSig = JSON.stringify((fr?.data || []).map(c => [c.id, c.likes, c.liked]));
    if (aSig !== feedSig.current.activity) { feedSig.current.activity = aSig; setActivity(fr?.data || []); }

    const pSig = JSON.stringify((pr?.data || []).map(p => [p.id, p.likes, p.liked, p.commentCount, p.text, p.mediaUrl]));
    if (pSig !== feedSig.current.posts) {
      feedSig.current.posts = pSig;
      // Measure every photo now, so each has its height before it scrolls in.
      prefetchRatios((pr?.data || []).map((p) => p.mediaUrl).filter(Boolean));
      // Merge, not replace: refresh like/comment counts + surface new posts, but
      // keep already-loaded comment threads and the optimistic like highlight —
      // so a background poll makes likes/comments populate live without flicker.
      setPosts((prev) => {
        const byId = Object.fromEntries(prev.map((p) => [p.id, p]));
        return (pr?.data || []).map((sp) => {
          const m = mapPost(sp), ex = byId[sp.id];
          return ex ? { ...m, comments: ex.comments?.length ? ex.comments : m.comments } : m;
        });
      });
    }
  }), [mapMatch, mapPost, sportId]);

  useFocusEffect(useCallback(() => {
    setLoading(true);
    fetchFeed().finally(() => setLoading(false));
    // Poll every 5s while the feed is focused so likes, comment counts and new
    // posts populate live (current-resources stand-in for a realtime socket).
    const poll = setInterval(() => { fetchFeed(); }, 5000);
    return () => clearInterval(poll);
  }, [fetchFeed]));

  // Minimum time the shimmer stays up. A warm refresh answers in well under
  // 100ms, and a skeleton that appears and disappears inside three frames reads
  // as a glitch rather than as "your feed is reloading".
  const REFRESH_SHIMMER_MS = 450;

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    const startedAt = Date.now();
    fetchFeed().finally(() => {
      const held = Math.max(0, REFRESH_SHIMMER_MS - (Date.now() - startedAt));
      setTimeout(() => setRefreshing(false), held);
    });
  }, [fetchFeed]);

  const toggleLike = useCallback(async (id) => {
    haptic.tick();
    // Optimistic flip, then reconcile with the server's real { liked, likes } —
    // persisted per-user (Like table) so it's still correct after the app restarts.
    setPosts((prev) => prev.map((po) =>
      po.id === id ? { ...po, liked: !po.liked, likes: Math.max(0, po.likes + (po.liked ? -1 : 1)) } : po));
    const res = await legendsApi.likePost(id);
    if (res.success) {
      setPosts((prev) => prev.map((po) => (po.id === id ? { ...po, liked: res.liked, likes: res.likes } : po)));
    }
  }, []);

  // Bookmark from the feed. Optimistic like the heart, then reconciled — the
  // server is the source of truth for whether the row exists.
  const toggleSave = useCallback(async (post) => {
    haptic.tick();
    setPosts((prev) => prev.map((po) => (po.id === post.id ? { ...po, saved: !po.saved } : po)));
    const res = await legendsApi.toggleSavePost(post.id);
    if (res.success) {
      setPosts((prev) => prev.map((po) => (po.id === post.id ? { ...po, saved: res.saved } : po)));
      showToast(res.saved ? 'Saved to your profile' : 'Removed from saved', 'success');
    }
  }, []);

  const loadComments = useCallback(async (postId) => {
    const res = await legendsApi.getComments(postId);
    if (res.success) {
      const mapped = (res.data || []).map((c) => ({ id: c.id, user: c.authorName || 'Player', text: c.text, color: colorFor(c.authorName) }));
      setPosts((prev) => prev.map((po) => (po.id === postId ? { ...po, comments: mapped, commentCount: mapped.length } : po)));
    }
  }, []);

  // Idempotent like on a highlight card — optimistic, then reconcile with the
  // server's authoritative { liked, likes }.
  const toggleHighlightLike = useCallback(async (id) => {
    haptic.tick();
    setActivity((prev) => prev.map((c) =>
      c.id === id ? { ...c, liked: !c.liked, likes: Math.max(0, (c.likes || 0) + (c.liked ? -1 : 1)) } : c));
    const res = await legendsApi.toggleFeedLike(id);
    if (res.success) {
      setActivity((prev) => prev.map((c) => (c.id === id ? { ...c, liked: res.data.liked, likes: res.data.likes } : c)));
    }
  }, []);

  const openComments = useCallback(async (post) => {
    setActivePost(post);
    loadComments(post.id);
  }, [loadComments]);

  // While the comments sheet is open, poll every 4s so comments others post
  // populate live.
  useEffect(() => {
    if (!activePost) return;
    const poll = setInterval(() => loadComments(activePost.id), 4000);
    return () => clearInterval(poll);
  }, [activePost, loadComments]);

  const addComment = useCallback(async (id, text) => {
    const res = await legendsApi.addComment(id, text);
    if (res.success) {
      setPosts((prev) => prev.map((po) => (po.id === id
        // The server returns the stored comment, author name included — use it
        // rather than "You", which showed until the next poll replaced it.
        ? { ...po, comments: [...po.comments, { id: res.data?.id || 'c' + Date.now(), user: res.data?.authorName || 'You', text, color: res.data?.authorName ? colorFor(res.data.authorName) : DS.lime }], commentCount: (po.commentCount || 0) + 1 }
        : po)));
    }
  }, [DS.lime]);

  // Removed from the list before the request returns — the alternative is a row
  // sitting there looking undeleted for a round trip. If the server refuses, it
  // goes back WHERE IT WAS: a failed delete that silently moved someone's post
  // to the top of the feed would be a worse bug than the one it is recovering
  // from.
  const deletePost = useCallback(async (post) => {
    let at = -1;
    setPosts((prev) => {
      at = prev.findIndex((x) => x.id === post.id);
      return prev.filter((x) => x.id !== post.id);
    });
    const res = await legendsApi.deletePost(post.id);
    if (res.success) { showToast('Post deleted', 'success'); return; }
    setPosts((prev) => {
      const next = [...prev];
      next.splice(at < 0 ? next.length : at, 0, post);
      return next;
    });
    showToast(res.error || 'Could not delete the post', 'error');
  }, []);

  const sharePost = useCallback(async (post) => {
    try {
      await Share.share({ message: `${post.author.name} on ${BRAND_NAME}:\n\n"${post.caption}"\n\n${BRAND_TAGLINE}` });
    } catch (e) {/* user dismissed */}
  }, []);

  // Circle card tap: scheduled → toss & lineup; live → scoring for the assigned
  // scorer, the live (auto-refreshing) scorecard for everyone else watching;
  // completed → scorecard.
  const openCircleMatch = useCallback(async (mt) => {
    // Non-cricket sports: the scorer starts a scheduled match via the shared
    // toss/squad setup (so the card's "Start Match" CTA is truthful); everything
    // else opens the shared match detail. Resuming a live non-cricket match to
    // score still happens from My Matches, as it did on the old SportFeed.
    if (!isCricket) {
      if (mt.status === 'scheduled' && mt.isScorer) {
        navigation.navigate('MatchSetup', {
          matchId: mt.id,
          team1: mt.a.name, team2: mt.b.name,
          team1Id: mt.team1Id, team2Id: mt.team2Id,
          venue: '', matchType: mt.matchType,
          sport: sportDef,
        });
      } else {
        navigation.navigate('MatchStats', { matchId: mt.id, sportName });
      }
      return;
    }

    if (mt.status === 'live') {
      // Everyone but the scorer lands on the scorecard, which opens on its LIVE
      // tab for a match in progress — the same single destination every other
      // branch below uses. This was the one call site left pointing at the old
      // LiveMatch screen after that screen was consolidated away, so a live
      // match tapped from the feed still reached the duplicate. The scorer goes
      // straight to scoring, because they came to score.
      navigation.navigate(mt.isScorer ? 'Scoring' : 'Scorecard', mt.isScorer ? { resume: true, matchId: mt.id } : { matchId: mt.id });
      return;
    }
    if (mt.status !== 'scheduled') { navigation.navigate('Scorecard', { matchId: mt.id }); return; }
    // Only the assigned scorer (creator by default) can start a scheduled match;
    // everyone else just views its info. The backend's toss/score endpoints reject
    // non-scorers too, so this keeps the UI honest instead of dead-ending on a 403.
    if (!mt.isScorer) { navigation.navigate('Scorecard', { matchId: mt.id }); return; }
    let firstInningId;
    const innRes = await legendsApi.getMatchInnings(mt.id);
    if (innRes.success && innRes.data?.length) firstInningId = innRes.data[0].id;
    navigation.navigate('TossLineup', {
      matchId: mt.id,
      team1: mt.a.name, team2: mt.b.name,
      team1Id: mt.team1Id, team2Id: mt.team2Id,
      overs: String(mt.overs || 20),
      matchType: mt.matchType || 'T20',
      firstInningId,
      sport: 'cricket',
    });
  }, [navigation, isCricket, sportName, sportDef]);

  const resetCompose = useCallback(() => {
    setComposeText(''); setComposeImage(null);
    setPollMode(false); setPollOptions(['', '']); setPollMulti(false);
  }, []);

  const submitPost = useCallback(async () => {
    const text = composeText.trim();
    if (pollMode) {
      const answers = pollAnswers(pollOptions);
      if (!text || answers.length < 2) return;
      setPosting(true);
      try {
        const res = await legendsApi.createPostPoll({ sport: sportId, question: text, options: answers, multi: pollMulti });
        if (res.success) {
          setPosts((prev) => [mapPost(res.data), ...prev]);
          resetCompose();
          setComposeOpen(false);
        } else {
          showToast(res.error || 'Couldn’t post the poll.', 'error');
        }
      } finally {
        setPosting(false);
      }
      return;
    }
    if (!text && !composeImage) return;
    setPosting(true);
    try {
      const res = await legendsApi.createPost({ sport: sportId, text: text || '📷', mediaUrl: composeImage });
      if (res.success) {
        setPosts((prev) => [mapPost(res.data), ...prev]);
        setComposeText('');
        setComposeImage(null);
        setComposeOpen(false);
      }
    } finally {
      setPosting(false);
    }
  }, [composeText, composeImage, mapPost, sportId, pollMode, pollOptions, pollMulti, resetCompose]);
  // What the Post button needs before it lights up.
  const canPost = pollMode
    ? !!composeText.trim() && pollAnswers(pollOptions).length >= 2
    : !!composeText.trim() || !!composeImage;

  const addComposePhoto = useCallback(async () => {
    setUploadingPhoto(true);
    const r = await pickAndUploadImage('feed');
    setUploadingPhoto(false);
    if (r.url) setComposeImage(r.url);
    else if (r.error) showToast(r.error, 'error', 3400, { title: 'Upload failed' });
  }, []);

  // keep the open sheet in sync with the latest comments
  const sheetPost = activePost ? posts.find((po) => po.id === activePost.id) : null;

  // Only the assigned scorer gets the "jump back into scoring" banner at the top —
  // for everyone else the red LIVE pill on the circle card is enough; the card
  // already taps through to the live scorecard, no separate banner needed.
  const liveMatch = matches.find((mt) => mt.live && mt.isScorer);

  const renderHeader =
  <View>

      {/* From Your Circle rail */}
      <View style={s.sectionHead}>
        <Text style={s.sectionTitle}>From Your Circle</Text>
        <TouchableOpacity accessibilityRole="button" onPress={() => navigation.navigate('MyCricketTab', { screen: 'Home' })}>
          <Text style={s.seeAll}>See all</Text>
        </TouchableOpacity>
      </View>
      <Text style={s.sectionSub}>Teams you’ve played for · friends’ recent matches</Text>
      <Animated.FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        data={matches}
        keyExtractor={item => item.id}
        snapToInterval={MATCH_CARD_W}
        decelerationRate="fast"
        bounces={false}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingHorizontal: (SW - MATCH_CARD_W) / 2, paddingVertical: 14 }}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { x: scrollX } } }],
          { useNativeDriver: true }
        )}
        ListEmptyComponent={
          (loading || refreshing) ? <Skeleton width={MATCH_CARD_W} height={208} radius={22} />
          : loadErr.matches ? (
            <View style={s.railEmpty}>
              <EmptyState compact icon="cloud-off-outline" title="Couldn't load matches"
                action={{ label: 'Try again', icon: 'refresh', onPress: onRefresh }} />
            </View>
          ) : (
            <View style={s.railEmpty}>
              <EmptyState compact icon={sportIcon} title="No matches in your circle yet"
                subtitle="Start one, or follow teams to see theirs here."
                action={{ label: 'Start a match', icon: 'plus', onPress: () => navigation.navigate('StartMatch') }} />
            </View>
          )}
        renderItem={({ item, index }) => {
          const inputRange = [
            (index - 1) * MATCH_CARD_W,
            index * MATCH_CARD_W,
            (index + 1) * MATCH_CARD_W,
          ];
          // Centre card sits full-size and opaque; neighbours shrink + fade a touch
          // and tilt slightly for a subtle cover-flow depth (kept readable, not edge-on).
          const scale = scrollX.interpolate({
            inputRange,
            outputRange: [0.86, 1, 0.86],
            extrapolate: 'clamp',
          });
          const opacity = scrollX.interpolate({
            inputRange,
            outputRange: [0.55, 1, 0.55],
            extrapolate: 'clamp',
          });
          const rotateY = scrollX.interpolate({
            inputRange,
            outputRange: ['32deg', '0deg', '-32deg'],
            extrapolate: 'clamp',
          });
          // Nudge each neighbour outward toward the screen edge to counter the inward
          // foreshortening from the rotation + scale, so its slanted near edge stays
          // clearly visible (a readable, tilted cover-flow peek — not edge-on).
          const translateX = scrollX.interpolate({
            inputRange,
            outputRange: [-28, 0, 28],
            extrapolate: 'clamp',
          });
          const zIndex = scrollX.interpolate({
            inputRange,
            outputRange: [0, 100, 0],
            extrapolate: 'clamp',
          });
          return (
            <Animated.View style={{
              width: MATCH_CARD_W,
              opacity,
              zIndex,
              elevation: zIndex,
              transform: [
                { perspective: 1000 },
                { translateX },
                { scale },
                { rotateY },
              ],
            }}>
              <CircleMatchCard match={item} onPress={() => openCircleMatch(item)} />
            </Animated.View>
          );
        }}
      />

      {/* Highlights rail — milestone + match-result cards from the activity feed */}
      {activity.length > 0 && (
        <>
          <View style={[s.sectionHead, { marginTop: 18 }]}>
            <Text style={s.sectionTitle}>Highlights</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.railContent}>
            {activity.map((it) => (
              <HighlightCard
                key={it.id}
                item={it}
                onLike={toggleHighlightLike}
                onOpen={() => it.payload?.matchId && navigation.navigate(isCricket ? 'Scorecard' : 'MatchStats', { matchId: it.payload.matchId, sportName })}
              />
            ))}
          </ScrollView>
        </>
      )}

      {/* Feed title */}
      <View style={[s.sectionHead, { marginTop: 18 }]}>
        <Text style={s.sectionTitle}>Latest from Players</Text>
      </View>
    </View>;


  return (
    <View style={s.root}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={DS.bg} />

      {/* top bar — overlaid on the list, so the list is padded by its MEASURED
          height. It used a fixed 80, but the bar includes the status-bar inset
          (~115pt on a Dynamic Island phone), so "From Your Circle" and its
          See all sat underneath it at the top of the feed. */}
      <View onLayout={(e) => { const h = Math.round(e.nativeEvent.layout.height); if (h && h !== topBarH) setTopBarH(h); }}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10, backgroundColor: DS.surfaceLow + 'E6', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: DS.border }}>
        <AppHeader transparent={true} />
      </View>

      <FlatList
        {...hideTabBar}
        // Pull-to-refresh swaps the posts for the shimmer, the way Instagram does
        // it: the spinner alone gives no sense that the feed is being rebuilt,
        // and stale cards sitting still under a spinner read as "nothing
        // happened". The rail above stays put — only the feed below reloads.
        data={refreshing ? [] : posts}
        keyExtractor={(it) => it.id}
        ListHeaderComponent={renderHeader}
        renderItem={({ item }) =>
        <PostCard post={item} onLike={toggleLike} onShare={sharePost} onComment={openComments} onSave={toggleSave}
          onDelete={deletePost}
                  onAuthor={(po) => navigation.navigate('PlayerProfile', { playerId: po.authorPlayerId, player: { id: po.authorPlayerId, name: po.author?.name } })} />
        }
        ListEmptyComponent={(loading || refreshing) ?
          <FeedSkeleton DS={DS} />
          : loadErr.posts ?
          <EmptyState icon="cloud-off-outline" title="Couldn't load posts" subtitle="Check your connection and try again."
            action={{ label: 'Try again', icon: 'refresh', onPress: onRefresh }} />
          : <EmptyState icon={sportIcon} title="No posts yet"
            subtitle={`Be the first to share a ${sportName.toLowerCase()} moment.`}
            action={{ label: 'Share a moment', icon: 'pencil-outline', onPress: () => setComposeOpen(true) }} />
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} />}
        showsVerticalScrollIndicator={false}
        // Was declared twice on this list — the second one won, so paddingBottom
        // was a flat 24 and the tab-bar clearance it was meant to carry never
        // applied. The last post sat behind the dock. Both intents, once.
        contentContainerStyle={{ paddingBottom: tabClear + 24, paddingTop: topBarH }} />


      <CommentsSheet post={sheetPost} onClose={() => setActivePost(null)} onAdd={addComment} />



      {/* Compose sheet */}
      <Modal visible={composeOpen} animationType="slide" transparent onRequestClose={() => setComposeOpen(false)}>
        <View style={s.composeBackdrop}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={s.composeSheet}>
              <View style={{ width: 36, height: 4, borderRadius: radiusScale.full, backgroundColor: DS.line, alignSelf: 'center', marginBottom: 16 }} />
              
              <View style={s.composeHead}>
                <TouchableOpacity accessibilityRole="button" onPress={() => setComposeOpen(false)} hitSlop={8}>
                  <Text style={s.composeCancel}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button"
                  style={[s.composePostBtn, !canPost && s.composePostBtnOff]}
                  onPress={submitPost}
                  disabled={posting || !canPost}
                  hitSlop={8}>
                  {posting
                    ? <ActivityIndicator color={DS.onLime} size="small" />
                    : <Text style={s.composePost}>Post</Text>}
                </TouchableOpacity>
              </View>

              <View style={{ flexDirection: 'row', marginTop: 4 }}>
                <View style={{ marginRight: 12 }}>
                  <HexAvatar round size={40} color={DS.surfaceHigh} uri={meUser?.avatarUrl} />
                </View>
                
                <View style={{ flex: 1 }}>
                  <TextInput
                    style={s.composeInput}
                    placeholder={pollMode ? 'Ask a question…' : `What's happening in ${sportName.toLowerCase()}?`}
                    placeholderTextColor={DS.textMuted}
                    value={composeText}
                    onChangeText={setComposeText}
                    multiline
                    autoFocus
                    maxLength={pollMode ? 200 : 500}
                    editable={!posting} />

                  {pollMode &&
                    <PollOptionsEditor options={pollOptions} setOptions={setPollOptions}
                      multi={pollMulti} setMulti={setPollMulti} disabled={posting} />
                  }
                  
                  {composeImage &&
                    <View style={s.composePreviewWrap}>
                      <Image source={{ uri: composeImage }} style={s.composePreview} resizeMode="cover" />
                      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} style={s.composePreviewX} onPress={() => setComposeImage(null)}>
                        <Icon name="close" size={16} color={DS.white} />
                      </TouchableOpacity>
                    </View>
                  }
                </View>
              </View>

              <View style={s.composeToolbar}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                  <TouchableOpacity hitSlop={8} accessibilityRole="button" accessibilityLabel="Add photo" style={s.composePhotoBtn}
                    onPress={() => { setPollMode(false); addComposePhoto(); }} disabled={uploadingPhoto || posting}>
                    {uploadingPhoto ? <ActivityIndicator size="small" color={DS.lime} />
                      : <Icon name="image-outline" size={24} color={DS.lime} />}
                  </TouchableOpacity>
                  <TouchableOpacity hitSlop={8} accessibilityRole="button" accessibilityLabel={pollMode ? 'Remove poll' : 'Add poll'}
                    accessibilityState={{ selected: pollMode }} style={[s.composePhotoBtn, pollMode && s.composeToolOn]}
                    onPress={() => { setComposeImage(null); setPollMode((v) => !v); }} disabled={posting}>
                    <Icon name="poll" size={24} color={pollMode ? DS.onLime : DS.lime} />
                  </TouchableOpacity>
                </View>
                <Text style={[s.composeCount, { color: composeText.length > (pollMode ? 180 : 450) ? DS.red : DS.textMuted, fontWeight: composeText.length > (pollMode ? 180 : 450) ? '700' : '500' }]}>{composeText.length}/{pollMode ? 200 : 500}</Text>
              </View>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </View>);

}

// ── styles ──────────────────────────────────────────────────────────────────
const makeS = (DS) => StyleSheet.create({
  root: { flex: 1, backgroundColor: DS.bg },

  topBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingTop: 16, paddingBottom: 10, paddingHorizontal: 16,
    borderBottomWidth: 1, borderBottomColor: DS.line
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandText: { fontSize: typeScale.title3.fontSize, fontWeight: '800', color: DS.textPrimary, letterSpacing: 1.5 },
  brandBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: DS.lime, borderRadius: radiusScale.sm, paddingHorizontal: 9, paddingVertical: 3 },
  brandBadgeText: { fontSize: typeScale.footnote.fontSize, fontWeight: '800', color: DS.bg, letterSpacing: 0.8 },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 18 },

  // Live-match resume banner (top of feed)
  resumeBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    marginHorizontal: 16, marginTop: 14, padding: 14, borderRadius: radiusScale.lg,
    backgroundColor: DS.lime,
  },
  resumeDot: { width: 10, height: 10, borderRadius: radiusScale.full, backgroundColor: DS.live },
  resumeTitle: { color: DS.onLime, fontSize: typeScale.micro.fontSize, fontWeight: '900', letterSpacing: 0.6, opacity: 0.9 },
  resumeSub: { color: DS.onLime, fontSize: typeScale.subhead.fontSize, fontWeight: '800', marginTop: 2 },
  resumeCta: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: DS.surfaceHighest, borderRadius: radiusScale.full, paddingHorizontal: 12, paddingVertical: 7,
  },
  resumeCtaTxt: { color: DS.onLime, fontSize: typeScale.footnote.fontSize, fontWeight: '900', letterSpacing: 0.5 },

  sectionHead: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingTop: 16
  },
  sectionTitle: { color: DS.textPrimary, fontSize: typeScale.title3.fontSize, fontWeight: '800', letterSpacing: 0.2 },
  seeAll: { color: DS.lime, fontSize: typeScale.callout.fontSize, fontWeight: '700' },
  sectionSub: { color: DS.textVariant, fontSize: typeScale.footnote.fontSize, fontWeight: '500', paddingHorizontal: 16, marginTop: 2 },

  railContent: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4, gap: CARD_GAP },

  railEmpty: { width: MATCH_CARD_W, minHeight: 208, alignItems: 'center', justifyContent: 'center', backgroundColor: DS.surface, borderRadius: radiusScale.xl, borderWidth: 1, borderColor: DS.line },


  fabText: { color: DS.onLime, fontWeight: '800', fontSize: typeScale.callout.fontSize, letterSpacing: 0.5 },
  composeBackdrop: { flex: 1, backgroundColor: fixed.blackA(0.5), justifyContent: 'flex-end' },
  composeSheet: { backgroundColor: DS.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32 },
  composeHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  composeCancel: { color: DS.textPrimary, fontSize: typeScale.body.fontSize, fontWeight: '500' },
  composePostBtn: { backgroundColor: DS.lime, paddingHorizontal: 18, paddingVertical: 8, borderRadius: radiusScale.xl },
  composePostBtnOff: { opacity: 0.5 },
  composePost: { color: DS.onLime, fontSize: typeScale.subhead.fontSize, fontWeight: '700' },
  composeInput: { color: DS.textPrimary, fontSize: typeScale.headline.fontSize, lineHeight: 26, minHeight: 80, maxHeight: 240, textAlignVertical: 'top', paddingTop: 6, paddingBottom: 16 },
  composeCount: { fontSize: typeScale.footnote.fontSize },
  composeToolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, borderTopWidth: 1, borderTopColor: DS.line, paddingTop: 12 },
  composePhotoBtn: { padding: 4, borderRadius: radiusScale.sm },
  composeToolOn: { backgroundColor: DS.lime },
  composePreviewWrap: { marginTop: 12, borderRadius: radiusScale.lg, overflow: 'hidden', marginBottom: 12 },
  composePreview: { width: '100%', height: 200, borderRadius: radiusScale.lg },
  composePreviewX: { position: 'absolute', top: 12, right: 12, width: 32, height: 32, borderRadius: radiusScale.full, backgroundColor: fixed.blackA(0.6), alignItems: 'center', justifyContent: 'center' }
});

const makeH = (DS) => StyleSheet.create({
  card: { 
    width: 190, backgroundColor: DS.surface, borderRadius: radiusScale.xl, padding: 14, gap: 6,
    borderWidth: 1, borderColor: DS.line,
    shadowColor: DS.mode === 'dark' ? DS.lime : fixed.black,
    shadowOpacity: DS.mode === 'dark' ? 0.2 : 0.05,
    shadowRadius: DS.mode === 'dark' ? 14 : 8,
    shadowOffset: { width: 0, height: 4 }, elevation: 3
  },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', borderRadius: radiusScale.sm, paddingHorizontal: 8, paddingVertical: 4 },
  badgeTxt: { fontSize: typeScale.micro.fontSize, fontWeight: '900', letterSpacing: 1 },
  title: { color: DS.textPrimary, fontSize: typeScale.subhead.fontSize, fontWeight: '800', marginTop: 2 },
  score: { color: DS.textPrimary, fontSize: typeScale.headline.fontSize, fontWeight: '900', letterSpacing: 0.4 },
  sub: { color: DS.textMuted, fontSize: typeScale.caption.fontSize, fontWeight: '600' },
  likeRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  likeTxt: { color: DS.textMuted, fontSize: typeScale.caption.fontSize, fontWeight: '700' },
});

const makeC = (DS, TYPO) => StyleSheet.create({
  card: {
    width: MATCH_CARD_W, backgroundColor: DS.surface, borderRadius: radiusScale.xl, padding: 15,
    borderWidth: 1, borderColor: DS.line,
    shadowColor: fixed.shadow, shadowOpacity: DS.mode === 'dark' ? 0.35 : 0.07, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4,
  },
  cardLive: { borderWidth: 1.5, borderColor: DS.lime + '88', shadowColor: DS.lime, shadowOpacity: 0.2, shadowRadius: 14 },

  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: { width: 7, height: 7, borderRadius: radiusScale.full, backgroundColor: DS.live },
  liveTxt: { fontFamily: TYPO.label.fontFamily, color: DS.live, fontSize: typeScale.caption.fontSize, fontWeight: '600', letterSpacing: 1.2, textTransform: 'uppercase' },
  statusTxt: { fontFamily: TYPO.label.fontFamily, color: DS.textMuted, fontSize: typeScale.caption.fontSize, fontWeight: '600', letterSpacing: 1.2, textTransform: 'uppercase' },
  leaguePill: { backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.xs, paddingHorizontal: 8, paddingVertical: 3 },
  leaguePillLive: { backgroundColor: DS.lime },
  leaguePillTxt: { fontFamily: TYPO.label.fontFamily, color: DS.textMuted, fontSize: typeScale.micro.fontSize, fontWeight: '900', letterSpacing: -0.5, textTransform: 'uppercase' },
  leaguePillTxtLive: { color: DS.onLime },

  teamsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  team: { flex: 1, alignItems: 'center', gap: 6 },
  teamAvatar: { width: 40, height: 40, borderRadius: radiusScale.full, alignItems: 'center', justifyContent: 'center', shadowColor: fixed.shadow, shadowOpacity: 0.15, shadowRadius: 3, elevation: 2 },
  teamAvatarTxt: { fontFamily: TYPO.headline.fontFamily, color: fixed.white, fontSize: typeScale.subhead.fontSize, fontWeight: '900' },
  teamName: { fontFamily: TYPO.label.fontFamily, color: DS.textPrimary, fontSize: typeScale.footnote.fontSize, fontWeight: '700', textAlign: 'center', lineHeight: 16 },
  teamScore: { fontFamily: TYPO.headline.fontFamily, color: DS.textPrimary, fontSize: typeScale.headline.fontSize, fontWeight: '900', fontVariant: ['tabular-nums'] },
  teamScoreOvers: { fontSize: typeScale.micro.fontSize, fontWeight: '700', color: DS.textMuted, fontVariant: ['tabular-nums'] },
  teamScoreMuted: { color: DS.textMuted },
  teamDivider: { width: 1, height: 46, backgroundColor: DS.line, marginHorizontal: 4 },
  vs: { fontFamily: TYPO.headline.fontFamily, color: DS.textMuted, fontSize: typeScale.callout.fontSize, fontWeight: '700', marginHorizontal: 4 },
  // Fixed height so the row occupies the same space with or without a chase
  // line — keeps every rail card the same height (see the render note above).
  chaseRow: { height: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, marginBottom: 10 },
  chaseLine: { fontSize: typeScale.micro.fontSize, fontWeight: '700', color: DS.textMuted, textAlign: 'center' },
  resultLine: { color: DS.success, fontWeight: '800', flexShrink: 1 },

  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  metaMuted: { fontFamily: TYPO.label.fontFamily, color: DS.textMuted, fontSize: typeScale.caption.fontSize, fontWeight: '700' },
  metaRR: { fontFamily: TYPO.label.fontFamily, fontSize: typeScale.caption.fontSize, fontWeight: '700' },
  track: { height: 5, backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.full, overflow: 'hidden', marginBottom: 12 },
  fill: { height: 5, backgroundColor: DS.lime, borderRadius: radiusScale.full, shadowColor: DS.lime, shadowOpacity: 0.6, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } },

  primaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: DS.lime, height: 40, borderRadius: radiusScale.md, shadowColor: DS.lime, shadowOpacity: 0.25, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  primaryBtnTxt: { fontFamily: TYPO.label.fontFamily, color: DS.onLime, fontSize: typeScale.footnote.fontSize, fontWeight: '700', letterSpacing: 0.8 },
  // Same style as My Cricket → Matches: soft green-tint fill, green bold text,
  // sentence case (no uppercase) — e.g. "D-Vigo-S XI won by 5 wickets".
});

const makeM = (DS) => StyleSheet.create({
  wrap: { marginHorizontal: 0, paddingVertical: 22, paddingHorizontal: 16, overflow: 'hidden' },
  photo: { width: '100%', backgroundColor: DS.surfaceHigh },   // height set dynamically by FeedPhoto (real aspect ratio)
  glow: {
    position: 'absolute', top: -40, right: -40, width: 160, height: 160, borderRadius: radiusScale.full,
    backgroundColor: DS.lime + '1A'
  },
  smallLabel: { color: DS.textMuted, fontSize: typeScale.micro.fontSize, fontWeight: '800', letterSpacing: 1.4 },
  bigRow: { flexDirection: 'row', alignItems: 'flex-end', marginTop: 6, gap: 8 },
  bigNum: { color: DS.textPrimary, fontSize: BIG_NUMERAL, fontWeight: '900', letterSpacing: -1, lineHeight: 58 },
  bigBalls: { color: DS.lime, fontSize: typeScale.title3.fontSize, fontWeight: '800', marginBottom: 10 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  metaTxt: { color: DS.textVariant, fontSize: typeScale.footnote.fontSize, fontWeight: '600' },

  resultTeams: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', marginVertical: 14, position: 'relative' },
  resultTeam: { alignItems: 'center', gap: 4, flex: 1 },
  resultScore: { color: DS.textPrimary, fontSize: typeScale.headline.fontSize, fontWeight: '900', marginTop: 6 },
  resultName: { color: DS.textMuted, fontSize: typeScale.micro.fontSize, fontWeight: '600' },
  vs: { position: 'absolute', color: DS.textMuted, fontSize: typeScale.caption.fontSize, fontWeight: '800', alignSelf: 'center' },

  photoIcon: { width: 84, height: 84, borderRadius: radiusScale.xxl, alignItems: 'center', justifyContent: 'center', marginTop: 8 }
});

const makeP = (DS) => StyleSheet.create({
  // ── Post menu + delete confirmation ──
  // The app's own sheet, not Alert.alert: dark, ordered as written, and with a
  // destructive item that is actually red on Android.
  sheetBackdrop: { flex: 1, backgroundColor: fixed.blackA(0.67), justifyContent: 'flex-end' },
  sheetBackdropCentre: { flex: 1, backgroundColor: fixed.blackA(0.67), alignItems: 'center', justifyContent: 'center', padding: 28 },
  sheet: {
    backgroundColor: DS.surfaceLow, borderTopLeftRadius: 22, borderTopRightRadius: 22,
    paddingTop: 10, paddingBottom: 24, paddingHorizontal: 8,
  },
  sheetHandle: { width: 40, height: 4, backgroundColor: DS.surfaceHighest, borderRadius: radiusScale.full, alignSelf: 'center', marginBottom: 12 },
  sheetTitle: { fontSize: typeScale.footnote.fontSize, fontWeight: '700', color: DS.textMuted, textAlign: 'center', marginBottom: 8 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 15 },
  sheetRowText: { fontSize: typeScale.subhead.fontSize, fontWeight: '600', color: DS.textPrimary },
  sheetCancel: { marginTop: 6, marginHorizontal: 8, paddingVertical: 14, borderRadius: radiusScale.lg, backgroundColor: DS.surfaceHigh, alignItems: 'center' },
  sheetCancelText: { fontSize: typeScale.subhead.fontSize, fontWeight: '800', color: DS.textVariant },

  confirmCard: { width: '100%', backgroundColor: DS.surfaceLow, borderRadius: radiusScale.xl, padding: 22, alignItems: 'center', gap: 10 },
  confirmIconRing: {
    width: 52, height: 52, borderRadius: radiusScale.full, alignItems: 'center', justifyContent: 'center',
    backgroundColor: DS.live + '22', marginBottom: 2,
  },
  confirmPreview: {
    flexDirection: 'row', alignItems: 'center', gap: 12, alignSelf: 'stretch',
    backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.lg, padding: 10, marginTop: 2,
  },
  confirmThumb: { width: 46, height: 46, borderRadius: radiusScale.md, backgroundColor: DS.surfaceHighest },
  confirmThumbText: { alignItems: 'center', justifyContent: 'center' },
  confirmCaption: { fontSize: typeScale.callout.fontSize, fontWeight: '600', color: DS.textPrimary, lineHeight: 19 },
  confirmMeta: { fontSize: typeScale.caption.fontSize, color: DS.textMuted, marginTop: 3 },
  confirmTitle: { fontSize: typeScale.headline.fontSize, fontWeight: '800', color: DS.textPrimary },
  confirmBody: { fontSize: typeScale.footnote.fontSize, color: DS.textVariant, textAlign: 'center', lineHeight: 19 },
  confirmRow: { flexDirection: 'row', gap: 10, marginTop: 8, alignSelf: 'stretch' },
  confirmCancel: { flex: 1, paddingVertical: 13, borderRadius: radiusScale.full, backgroundColor: DS.surfaceHigh, alignItems: 'center' },
  confirmCancelText: { fontSize: typeScale.subhead.fontSize, fontWeight: '800', color: DS.textVariant },
  confirmDelete: { flex: 1, paddingVertical: 13, borderRadius: radiusScale.full, backgroundColor: DS.live, alignItems: 'center' },
  confirmDeleteText: { fontSize: typeScale.subhead.fontSize, fontWeight: '800', color: DS.white },

  card: { 
    backgroundColor: DS.surface, marginTop: 16, marginHorizontal: 16, paddingBottom: 16, borderRadius: radiusScale.xxl,
    borderWidth: 1, borderColor: DS.line, overflow: 'hidden',
    shadowColor: fixed.shadow, shadowOpacity: DS.mode === 'dark' ? 0.25 : 0.05, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 5
  },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 13 },
  nameRow: { flexDirection: 'row', alignItems: 'center' },
  name: { fontSize: typeScale.subhead.fontSize, fontWeight: '800', color: DS.textPrimary, letterSpacing: -0.3 },
  sub: { color: DS.textMuted, fontSize: typeScale.caption.fontSize, marginTop: 1 },
  
  actionWrap: { borderTopWidth: 1, borderTopColor: DS.line, paddingTop: 4 },
  actions: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingTop: 10, paddingBottom: 2, gap: 18 },
  // Fixed height and centred: the icons have different intrinsic glyph heights
  // (a heart is taller than a speech bubble at the same point size), so without
  // a box to sit in they align to their own bounding boxes and look staggered.
  actionBtn: { height: ACTION_ICON + 4, flexDirection: 'row', alignItems: 'center', gap: 4 },
  actionCount: { color: DS.textMuted, fontSize: typeScale.caption.fontSize, fontWeight: '700' },

  // Sits under the action row, so it keeps the same 14pt gutter and a gap that
  // reads as a separate line rather than a second row of the same control.
  likesRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingTop: 8 },
  likes: { color: DS.textPrimary, fontSize: typeScale.footnote.fontSize, fontWeight: '600' },
  bold: { fontWeight: '800', color: DS.textPrimary },
  caption: { color: DS.textVariant, fontSize: typeScale.callout.fontSize, lineHeight: 20, paddingHorizontal: 14, paddingTop: 5 },
  commentsBtn: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingTop: 8 },
  viewComments: { color: DS.textMuted, fontSize: typeScale.footnote.fontSize },
});

const makeCm = (DS) => StyleSheet.create({
  empty: { color: DS.textMuted, fontSize: typeScale.footnote.fontSize, textAlign: 'center', paddingVertical: 24 },
  commentRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9 },
  commentUser: { color: DS.textPrimary, fontSize: typeScale.footnote.fontSize, fontWeight: '800' },
  commentTxt: { color: DS.textVariant, fontSize: typeScale.callout.fontSize, marginTop: 1 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    flex: 1, minHeight: 40, color: DS.textPrimary, fontSize: typeScale.callout.fontSize,
    backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.xl, paddingHorizontal: 14, paddingVertical: 8,
  },
});
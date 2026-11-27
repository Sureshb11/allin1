import React, { useState, useCallback, useLayoutEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Alert, Share, ActivityIndicator, Image, RefreshControl
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { pickAndUploadImage } from '../utils/imageUpload';
import { useFocusEffect } from '@react-navigation/native';
import AppHeader from '../components/AppHeader';
import { setCurrentAvatar, clearCurrentUser } from '../utils/currentUser';
import { clearUnreadCount } from '../utils/unreadCount';
import { clearUnreadChats } from '../utils/unreadChats';
import { clearPlayerSetup } from '../utils/playerSetup';
import legendsApi from '../services/LegendsApi';
import { unregisterFromPush } from '../services/push';
import { AppText, Avatar, Button, Card, ListRow, Skeleton, Tabs } from '../components/ui';
import { space, type, radius as radiusScale } from '../theme/tokens';

import { BRAND_NAME, BRAND_TAGLINE } from '../components/BrandLogo';
import { useHideTabBarOnScroll, useTabBarClearance } from '../components/AutoHideTabBar';
import { getSelectedSport } from '../utils/selectedSport';
import { roleLabel } from '../utils/squadOrder';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';

import { showToast } from '../components/Toast';
import { fmtMonthYear } from '../utils/format';
// Shaped like the hero (cover, avatar, name, actions) and the first cards.
function ProfileSkeleton({ DS }) {
  return (
    <View style={{ flex: 1, backgroundColor: DS.bg }}>
      <Skeleton width="100%" height={220} radius={0} />
      <View style={{ alignItems: 'center', marginTop: -60, gap: space.md }}>
        <Skeleton circle size={120} />
        <Skeleton width={180} height={24} />
        <Skeleton width={100} height={14} />
        <View style={{ flexDirection: 'row', gap: space.sm, alignSelf: 'stretch', paddingHorizontal: space.xl }}>
          <View style={{ flex: 1 }}><Skeleton width="100%" height={36} radius={18} /></View>
          <View style={{ flex: 1 }}><Skeleton width="100%" height={36} radius={18} /></View>
        </View>
      </View>
      <View style={{ padding: space.xl, gap: space.lg }}>
        <Skeleton width="100%" height={160} radius={20} />
        <Skeleton.List card rows={2} avatar={0} />
      </View>
    </View>
  );
}

export default function ProfileScreen({ navigation }) {
  const { colors: DS, mode, setMode } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const hideTabBar = useHideTabBarOnScroll();
  const tabClear = useTabBarClearance();

  const [profile, setProfile] = useState({});
  const [player, setPlayer] = useState(null);
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [uploading, setUploading] = useState(null);
  const [statsStatus, setStatsStatus] = useState(null);
  // Counts come back on /users/me alongside the profile, so the header has them
  // on first paint rather than after a second request.
  const [follow, setFollow] = useState({ followerCount: 0, followingCount: 0, postCount: 0 });


  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  const uploadRef = useRef(false);

  const loadProfile = useCallback(async () => {
    if (uploadRef.current) return;
    try {
      const profileRes = await legendsApi.getUserProfile(getSelectedSport().sport?.id);
      if (profileRes.success) {
        setProfile(profileRes.data);
        setPlayer(profileRes.player || null);
        setTeams(profileRes.teams || []);
        setFollow({
          followerCount: profileRes.followerCount || 0,
          followingCount: profileRes.followingCount || 0,
          postCount: profileRes.postCount || 0,
        });
        setCurrentAvatar(profileRes.data?.avatarUrl || null);

        if (profileRes.player?.id) {
          const statusRes = await legendsApi.getHistoricalStatsStatus(profileRes.player.id);
          if (statusRes.success) {
            setStatsStatus(statusRes.submission);
          }
        }
      }
      

    } catch {
      showToast('Failed to load profile data', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { loadProfile(); }, [loadProfile]));

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadProfile().finally(() => setRefreshing(false));
  }, [loadProfile]);

  const shareProfile = async () => {
    const sp = getSelectedSport().sport || { name: 'Cricket' };
    const name = profile.name || `${profile.firstName || ''} ${profile.lastName || ''}`.trim() || 'Player';
    const bits = [
      roleLabel(player?.role, sp.id),
      player?.team?.name && `plays for ${player.team.name}`,
    ].filter(Boolean).join(' · ');
    try {
      await Share.share({
        message: `🏆 ${name} on ${BRAND_NAME} · ${sp.name}\n` +
          (bits ? `${bits}\n` : '') +
          `${BRAND_NAME} — ${BRAND_TAGLINE}`,
      });
    } catch {}
  };

  const handleLogout = () => {
    Alert.alert('Logout', 'Are you sure you want to logout?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Logout', style: 'destructive',
        onPress: async () => {
          await unregisterFromPush();
          await legendsApi.logout();
          clearCurrentUser();
          // Same reason: the next account must not inherit this one's badge.
          clearUnreadCount();
          clearUnreadChats();
          clearPlayerSetup();
          const root = navigation.getParent('RootStack') || navigation;
          root.reset({ index: 0, routes: [{ name: 'Auth' }] });
        },
      },
    ]);
  };

  const uploadPhoto = async (which) => {
    const field = which === 'avatar' ? 'avatarUrl' : 'coverUrl';
    try {
      uploadRef.current = true;
      const result = await pickAndUploadImage('avatars');
      // A failed pick/upload comes back as { error } — it was ignored, so the
      // photo just silently didn't change.
      if (result?.error) showToast(String(result.error), 'error', 3400, { title: 'Could not upload photo' });
      if (result?.url) {
        setUploading(which);
        setProfile((prev) => ({ ...prev, [field]: result.url }));
        if (which === 'avatar') setCurrentAvatar(result.url);
        const upRes = await legendsApi.updateUserProfile({ [field]: result.url });
        if (upRes.success && upRes.data) setProfile(upRes.data);
        else if (!upRes.success) showToast(upRes.error || 'Please try again', 'error', 3400, { title: 'Could not save photo' });
      }
    } catch (e) {
      showToast(e?.message || 'Please try again', 'error', 3400, { title: 'Could not upload photo' });
    } finally {
      uploadRef.current = false;
      setUploading(null);
      loadProfile();
    }
  };

  // The sport picker lives on the RootStack (sibling of MainApp); choosing one
  // resets into that sport, and back returns here.
  const openSportPicker = () => {
    const root = navigation?.getParent?.('RootStack') || navigation;
    root?.navigate?.('SportPicker');
  };

  if (loading) return <ProfileSkeleton DS={DS} />;

  const displayName = profile.name || `${profile.firstName || ''} ${profile.lastName || ''}`.trim() || 'Your Name';
  const initials = (displayName === 'Your Name' ? 'U' : displayName)
    .split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
  const isPremium = profile.plan === 'pro';
  const sport = getSelectedSport().sport || { id: 'cricket', name: 'Cricket' };
  const role = roleLabel(player?.role, sport.id);
  const isCricket = sport.id === 'cricket';
  const hasPlayInfo = !!(role || player?.battingStyle || player?.bowlingStyle);
  const place = [profile.city, profile.district, profile.state, profile.country]
    .filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ');
  const memberSince = profile.createdAt
    ? fmtMonthYear(profile.createdAt)
    : null;

  return (
    <View style={styles.container}>
      <AppHeader />
      <ScrollView showsVerticalScrollIndicator={false}
        {...hideTabBar} contentContainerStyle={{ paddingBottom: tabClear }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh}
            tintColor={DS.lime} colors={[DS.lime]} />
        }>
        
        {/* ── Premium Player Card Hero ── */}
        <View style={styles.hero}>
          <TouchableOpacity hitSlop={8} activeOpacity={0.9} onPress={() => uploadPhoto('cover')} disabled={!!uploading} style={styles.coverWrap}
            accessibilityRole="button" accessibilityLabel="Change cover photo">
            {profile.coverUrl ? (
              <Image source={{ uri: profile.coverUrl }} style={styles.coverPhoto} resizeMode="cover" />
            ) : profile.avatarUrl ? (
              <Image source={{ uri: profile.avatarUrl }} style={styles.coverPhoto} resizeMode="cover" blurRadius={20} />
            ) : (
              <View style={[styles.coverPhoto, { backgroundColor: DS.lime }]} />
            )}
            
            {/* Smooth Gradient Fade to Background */}
            <View style={StyleSheet.absoluteFillObject}>
              <Svg width="100%" height="100%">
                <Defs>
                  <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={DS.bg} stopOpacity="0" />
                    <Stop offset="0.6" stopColor={DS.bg} stopOpacity="0.4" />
                    <Stop offset="1" stopColor={DS.bg} stopOpacity="1" />
                  </LinearGradient>
                </Defs>
                <Rect width="100%" height="100%" fill="url(#fade)" />
              </Svg>
            </View>

            <View style={styles.coverUploadOverlay}>
              {uploading === 'cover' ? <ActivityIndicator size="small" color={DS.white} /> : <Icon name="camera" size={18} color={DS.white} />}
            </View>
          </TouchableOpacity>

          {/* Floating Glass Avatar */}
          <View style={styles.avatarWrap}>
            <TouchableOpacity activeOpacity={0.9} onPress={() => uploadPhoto('avatar')} disabled={!!uploading} style={styles.largeAvatar}
              accessibilityRole="button" accessibilityLabel="Change profile photo">
              {profile.avatarUrl ? (
                <Image source={{ uri: profile.avatarUrl }} style={styles.avatarImage} resizeMode="cover" />
              ) : (
                <View style={[styles.avatarImage, { backgroundColor: DS.surfaceHighest, alignItems: 'center', justifyContent: 'center' }]}>
                  <Text style={[styles.avatarText, { color: DS.lime }]}>{initials}</Text>
                </View>
              )}
              <View style={styles.uploadOverlay}>
                {uploading === 'avatar' ? <ActivityIndicator size="small" color={DS.textPrimary} /> : <Icon name="camera" size={16} color={DS.textPrimary} />}
              </View>
            </TouchableOpacity>
          </View>

          {/* Player Identity */}
          <View style={styles.heroInfo}>
            <Text style={styles.heroName}>{displayName}</Text>
            {!!role && <Text style={[styles.heroRole, { color: DS.lime }]}>{role.toUpperCase()}</Text>}
            {!!profile.phone && <Text style={styles.heroPhone}>{profile.phone}</Text>}
            
            {/* Sleek Pills */}
            <View style={styles.heroPills}>
              {isPremium && (
                <View style={[styles.pill, { borderColor: DS.lime, backgroundColor: DS.lime + '1A' }]}>
                  <Icon name="star-circle" size={12} color={DS.lime} />
                  <Text style={[styles.pillText, { color: DS.lime }]}>Premium</Text>
                </View>
              )}
              {!!place && (
                <View style={styles.pill}>
                  <Icon name="map-marker" size={12} color={DS.textVariant} />
                  <Text style={styles.pillText} numberOfLines={1}>{place}</Text>
                </View>
              )}
              {!!memberSince && (
                <View style={styles.pill}>
                  <Icon name="calendar-blank" size={12} color={DS.textVariant} />
                  <Text style={styles.pillText}>Since {memberSince}</Text>
                </View>
              )}
            </View>

            {/* Followers · Following. Two numbers, both tappable, opening the
                same list on the tab you asked for — the shape every social
                profile uses, so it needs no explaining.

                Only drawn once a player row exists. Followers attach to a
                player, not to an account, so before you have one the honest
                answer is not "0 followers" but that there is nothing to follow
                yet, and a pair of dead zeros says the wrong thing. */}
            {!!player?.id && (
              <View style={styles.followStats}>
                {[
                  ['posts', follow.postCount, follow.postCount === 1 ? 'Post' : 'Posts'],
                  ['followers', follow.followerCount, follow.followerCount === 1 ? 'Follower' : 'Followers'],
                  ['following', follow.followingCount, 'Following'],
                ].map(([key, count, label], i) => (
                  <View key={key} style={styles.followStatWrap}>
                    {i > 0 && <View style={styles.followDivider} />}
                    <TouchableOpacity
                      style={styles.followStat}
                      activeOpacity={0.7}
                      onPress={() => (key === 'posts'
                        ? navigation.navigate('PlayerPosts', { playerId: player.id, name: displayName, sport: sport.id })
                        : navigation.navigate('FollowList', { playerId: player.id, name: displayName, initialTab: key }))}
                      accessibilityRole="button"
                      accessibilityLabel={`${count} ${label}`}>
                      <Text style={styles.followStatNum}>{count}</Text>
                      <Text style={styles.followStatLbl}>{label}</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}

            {/* The profile's own actions, where a profile keeps them. They were a
                second floating bar above the dock, beside Log out. */}
            <View style={styles.heroActions}>
              <Button label="Edit profile" icon="account-edit" variant="secondary" size="sm" style={{ flex: 1 }}
                onPress={() => navigation.navigate('EditPlayerProfile')} />
              <Button label="Share" icon="share-variant" variant="secondary" size="sm" style={{ flex: 1 }}
                onPress={shareProfile} />
            </View>
          </View>
        </View>

        <View style={styles.body}>
          
          {/* ── Bento Box: How I Play ── */}
          <View style={styles.bentoSection}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Sports Identity</Text>
            </View>
            
            {hasPlayInfo ? (
              <View style={styles.bentoGrid}>
                {/* Full Width Role Card */}
                <View style={[styles.bentoCard, styles.bentoFullWidth]}>
                  <View style={[styles.bentoIconBadge, { backgroundColor: DS.lime + '22' }]}>
                    <Icon name="account-star" size={20} color={DS.lime} />
                  </View>
                  <View>
                    <Text style={styles.bentoLabel}>Role</Text>
                    <Text style={styles.bentoValue}>{role || 'Not set'}</Text>
                  </View>
                </View>
                
                {/* Half Width Cards */}
                {isCricket && (
                  <View style={styles.bentoRow}>
                    <View style={styles.bentoCardHalf}>
                      <View style={[styles.bentoIconBadge, { backgroundColor: DS.surfaceHighest }]}>
                        <Icon name="cricket" size={20} color={DS.textPrimary} />
                      </View>
                      <View style={{ marginTop: 16 }}>
                        <Text style={styles.bentoLabel}>Bats</Text>
                        <Text style={styles.bentoValue} numberOfLines={1}>{player?.battingStyle || 'Not set'}</Text>
                      </View>
                    </View>
                    
                    <View style={styles.bentoCardHalf}>
                      <View style={[styles.bentoIconBadge, { backgroundColor: DS.surfaceHighest }]}>
                        <Icon name="bowling" size={20} color={DS.textPrimary} />
                      </View>
                      <View style={{ marginTop: 16 }}>
                        <Text style={styles.bentoLabel}>Bowls</Text>
                        <Text style={styles.bentoValue} numberOfLines={1}>{player?.bowlingStyle === 'None' ? "Doesn't bowl" : (player?.bowlingStyle || 'Not set')}</Text>
                      </View>
                    </View>
                  </View>
                )}
              </View>
            ) : (
              <TouchableOpacity accessibilityRole="button" style={[styles.bentoCard, styles.inviteCard, { borderColor: DS.lime }]} activeOpacity={0.85} onPress={() => navigation.navigate('EditPlayerProfile')}>
                <View style={[styles.bentoIconBadge, { backgroundColor: DS.lime + '22' }]}>
                  <Icon name="account-plus" size={22} color={DS.lime} />
                </View>
                <View style={{ flex: 1, marginLeft: 16 }}>
                  <Text style={styles.inviteTitle}>Tell us how you play</Text>
                  <Text style={styles.inviteBlurb}>Your role and style show up in squad lists and scorecards.</Text>
                </View>
                <Icon name="chevron-right" size={22} color={DS.lime} />
              </TouchableOpacity>
            )}
          </View>

          {/* ── Teams Banner ── */}
          {teams.length > 0 && (
            <View style={styles.bentoSection}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>{teams.length === 1 ? 'My Team' : `My Teams (${teams.length})`}</Text>
              </View>
              {teams.map((t) => (
                <TouchableOpacity accessibilityRole="button" key={t.id} style={styles.teamBanner} activeOpacity={0.85} onPress={() => navigation.navigate('TeamProfile', { teamId: t.id })}>
                  <Avatar name={t.name} uri={t.logoUrl} size={56} shape="rounded" />
                  <View style={{ flex: 1, paddingRight: 16 }}>
                    <Text style={styles.teamBannerName} numberOfLines={2}>{t.name}</Text>
                    {!!(t.city || t.homeGround) && <Text style={styles.teamBannerMeta} numberOfLines={1}>{t.city || t.homeGround}</Text>}
                  </View>
                  <Icon name="chevron-right" size={24} color={DS.textMuted} />
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* ── About ── */}
          {!!profile.bio && (
            <View style={styles.bentoSection}>
              <Text style={styles.sectionTitle}>About</Text>
              <View style={styles.bioCard}>
                <Text style={styles.bioText}>{profile.bio}</Text>
              </View>
            </View>
          )}

          {/* ── Tactile Stats Cards ── */}
          <View style={styles.bentoSection}>
            <Text style={styles.sectionTitle}>Performance</Text>
            
            {/* One card of tappable rows. The upload row says where a past-stats
                upload stands; while it's pending there's nothing to tap. */}
            <Card padding="none">
              {(!statsStatus || statsStatus.status !== 'approved') && (() => {
                const st = statsStatus?.status;
                return (
                  <ListRow divider
                    icon={st === 'pending' ? 'clock-outline' : st === 'rejected' ? 'alert-circle' : 'cloud-upload'}
                    tone={st === 'rejected' ? 'danger' : 'primary'}
                    title={st === 'pending' ? 'Pending verification' : st === 'rejected' ? 'Upload rejected' : 'Upload past stats'}
                    subtitle={st === 'pending' ? 'Admin is reviewing your scorecard'
                      : st === 'rejected' ? (statsStatus.adminNote || 'Please try uploading again') : 'Bring in your old scorecards'}
                    numberOfLines={2}
                    chevron={st !== 'pending'}
                    onPress={st === 'pending' ? undefined : () => navigation.navigate('HistoricalStatsSource', { sport })} />
                );
              })()}
              <ListRow divider icon="chart-box" title="My stats & career" subtitle="Career totals, recent form and honours" chevron
                onPress={() => navigation.navigate('Pavilion', { tab: 'My Stats' }, { pop: true })} />
              <ListRow icon="bookmark" title="Saved posts" subtitle="Posts you bookmarked from the feed" chevron
                onPress={() => navigation.navigate('SavedPosts')} />
            </Card>
          </View>

          {/* ── Settings — sport, appearance, and Log out last, behind its
              confirmation, away from the everyday actions. ── */}
          <View style={styles.bentoSection}>
            <Text style={styles.sectionTitle}>Settings</Text>
            <Card padding="none">
              <ListRow icon={sport.icon || 'swap-horizontal'} title="Sport" trailing={sport.name} chevron divider
                onPress={openSportPicker} accessibilityLabel={`Sport, ${sport.name}. Change`} />
              <View style={styles.appearance}>
                <AppText variant="footnote" weight="700" tone="secondary">Appearance</AppText>
                <Tabs variant="segmented" value={mode} onChange={setMode}
                  items={[{ key: 'dark', label: 'Dark' }, { key: 'light', label: 'Light' }, { key: 'sunlight', label: 'Sunlight' }]} />
              </View>
              <ListRow icon="logout" title="Log out" tone="danger" onPress={handleLogout} />
            </Card>
          </View>

        </View>
      </ScrollView>

    </View>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  followStats: { flexDirection: 'row', alignItems: 'center', marginTop: 14 },
  followStatWrap: { flexDirection: 'row', alignItems: 'center' },
  followStat: { alignItems: 'center', paddingHorizontal: 18, paddingVertical: 4 },
  followStatNum: { fontSize: type.headline.fontSize, fontWeight: '900', color: DS.textPrimary, letterSpacing: -0.4, fontVariant: ['tabular-nums'] },
  followStatLbl: { fontSize: type.micro.fontSize, fontWeight: '700', color: DS.textMuted, letterSpacing: 0.6, marginTop: 1 },
  followDivider: { width: StyleSheet.hairlineWidth, height: 26, backgroundColor: DS.surfaceHighest },

  container: { flex: 1, backgroundColor: DS.bg },

  // Hero / Player Card
  hero: { backgroundColor: DS.bg, paddingBottom: 14 },
  coverWrap: { width: '100%', height: 200, position: 'relative' },
  coverPhoto: { width: '100%', height: '100%' },
  coverUploadOverlay: {
    position: 'absolute', top: 16, right: 16,
    backgroundColor: DS.overlay, width: 36, height: 36, borderRadius: radiusScale.full,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: DS.border,
  },
  
  avatarWrap: { alignItems: 'center', marginTop: -60, zIndex: 10 },
  largeAvatar: {
    width: 120, height: 120, borderRadius: radiusScale.full,
    backgroundColor: DS.surfaceHighest,
    padding: 6,
    borderWidth: DS.mode === 'dark' ? 2.5 : 0,
    borderColor: DS.mode === 'dark' ? DS.lime + '44' : 'transparent',
    shadowColor: DS.mode === 'dark' ? DS.lime : DS.onLime,
    shadowOffset: { width: 0, height: DS.mode === 'dark' ? 0 : 8 },
    shadowOpacity: DS.mode === 'dark' ? 0.3 : 0.15,
    shadowRadius: DS.mode === 'dark' ? 16 : 12,
    elevation: 10,
  },
  avatarImage: { width: '100%', height: '100%', borderRadius: radiusScale.xxl, backgroundColor: DS.surfaceHigh },
  avatarText: { fontSize: type.display.fontSize, fontWeight: '900', letterSpacing: -1 },
  uploadOverlay: {
    position: 'absolute', bottom: 0, right: 0,
    backgroundColor: DS.surfaceHigh, width: 36, height: 36, borderRadius: radiusScale.full,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 3, borderColor: DS.bg,
  },
  
  heroInfo: { alignItems: 'center', marginTop: 10, paddingHorizontal: 20 },
  heroName: { fontSize: type.largeTitle.fontSize, fontWeight: '900', color: DS.textPrimary, letterSpacing: -1, textAlign: 'center' },
  heroRole: { fontSize: type.footnote.fontSize, fontWeight: '800', letterSpacing: 1.5, marginTop: 4, textAlign: 'center' },
  heroPhone: { fontSize: type.footnote.fontSize, color: DS.textMuted, marginTop: 4, fontWeight: '500', textAlign: 'center' },
  
  heroPills: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: DS.surfaceHigh, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radiusScale.lg,
    borderWidth: 1, borderColor: DS.surfaceHighest,
  },
  pillText: { fontSize: type.caption.fontSize, color: DS.textVariant, fontWeight: '700' },

  body: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: space.xl },
  heroActions: { flexDirection: 'row', gap: space.sm, alignSelf: 'stretch', marginTop: space.lg },
  appearance: { padding: space.lg, gap: space.sm, borderBottomWidth: 1, borderBottomColor: DS.border },

  // Bento Sections
  bentoSection: { marginBottom: 12 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6, paddingHorizontal: 4 },
  sectionTitle: { fontSize: type.footnote.fontSize, fontWeight: '800', color: DS.textMuted, letterSpacing: 1, textTransform: 'uppercase' },
  sectionAction: { fontSize: type.footnote.fontSize, fontWeight: '800' },
  
  bentoGrid: { gap: 8 },
  bentoRow: { flexDirection: 'row', gap: 8 },
  bentoCard: {
    backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.lg, padding: 14,
    borderWidth: 1, borderColor: DS.surfaceHighest,
  },
  bentoFullWidth: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  bentoCardHalf: {
    flex: 1, backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.lg, padding: 14,
    borderWidth: 1, borderColor: DS.surfaceHighest,
  },
  bentoIconBadge: { width: 36, height: 36, borderRadius: radiusScale.md, alignItems: 'center', justifyContent: 'center' },
  bentoLabel: { fontSize: type.caption.fontSize, fontWeight: '600', color: DS.textMuted, marginBottom: 4 },
  bentoValue: { fontSize: type.body.fontSize, fontWeight: '800', color: DS.textPrimary },

  inviteCard: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5 },
  inviteTitle: { fontSize: type.body.fontSize, fontWeight: '800', color: DS.textPrimary, marginBottom: 4 },
  inviteBlurb: { fontSize: type.footnote.fontSize, fontWeight: '500', color: DS.textMuted, lineHeight: 18 },

  // Teams Banner
  teamBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12,
    backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.lg,
    borderWidth: 1, borderColor: DS.surfaceHighest,
    marginBottom: 8,
  },
  teamBannerName: { fontSize: type.headline.fontSize, fontWeight: '800', color: DS.textPrimary, marginBottom: 4 },
  teamBannerMeta: { fontSize: type.footnote.fontSize, fontWeight: '600', color: DS.textMuted },

  // Bio
  bioCard: { backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.lg, padding: 16, borderWidth: 1, borderColor: DS.surfaceHighest },
  bioText: { fontSize: type.subhead.fontSize, fontWeight: '500', color: DS.textPrimary, lineHeight: 22 },

  // Tactile Stats Cards


});

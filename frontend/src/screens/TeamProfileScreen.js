// ─────────────────────────────────────────────────────────────────────────────
// TeamProfileScreen — the full team hub.
//
// Anyone can view a team's profile; the team ADMIN (owner) additionally gets
// inline edit controls to manage everything from one place:
//   · logo + cover photo   (picked from the library → Vercel Blob → team record)
//   · squad members         (add by name / remove)
//   · matches               (recent fixtures & results)
//   · standings/leaderboard (same-sport table, this team highlighted)
//   · stats                 (played / won / win% / rank / runs / wickets)
//   · achievements & awards (free-text honours + a structured awards list)
//   · gallery               (team photos → Vercel Blob)
//
// One request (`getTeamProfile`) fills the whole screen; after any edit we reload
// it so every section stays in sync.
// ─────────────────────────────────────────────────────────────────────────────
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import React, { useState, useEffect, useCallback, useLayoutEffect, useRef } from 'react';
import { liveFirst } from '../utils/liveFirst';
import {
  View, Text, StyleSheet, ScrollView, Image, TextInput, TouchableOpacity,
  ActivityIndicator, Modal, Dimensions, Alert, Switch, Animated, Linking, RefreshControl } from 'react-native';
import { Avatar, Button } from '../components/ui';
import { type, type as typeScale, radius as radiusScale, fixed } from '../theme/tokens';
import Reanimated, { FadeInRight, FadeInLeft, useSharedValue, useAnimatedStyle, withTiming, Easing } from 'react-native-reanimated';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useFocusEffect } from '@react-navigation/native';
import { getFind } from '../sports/find';
import { roleLabel } from '../utils/squadOrder';
import ScreenHeader from '../components/ScreenHeader';
import EmptyState from '../components/EmptyState';
import legendsApi from '../services/LegendsApi';
import TeamStats from '../components/TeamStats';
import { makeControls, controlColors } from '../theme/controls';
import { teamNameSize } from '../utils/teamNameSize';
import { GestureDetector } from 'react-native-gesture-handler';
import { useFilterSwipe, filterEntering } from '../utils/useFilterSwipe';
import { pickAndUploadImage } from '../utils/imageUpload';
import { showToast } from '../components/Toast';
import { useCurrentUser } from '../utils/currentUser';
import { sportMeta } from '../sports';
import { useHideTabBarOnScroll, useTabBarClearance, useDockLock } from '../components/AutoHideTabBar';

import KeyboardSafe from '../components/KeyboardSafe';
import { fmtDate, fmtTime } from '../utils/format';
const { width: SCREEN_W } = Dimensions.get('window');
const GALLERY_COLS = 3;
const GALLERY_GAP = 6;

const initials = (name) =>
  (name || '').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();

function TeamProfileSkeleton({ DS }) {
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
      <Animated.View style={{ height: 160, backgroundColor: DS.surfaceHigh, opacity: pulseAnim }} />
      <View style={{ paddingHorizontal: 16, marginTop: -40 }}>
        <Animated.View style={{ width: 80, height: 80, borderRadius: radiusScale.full, backgroundColor: DS.surface, borderWidth: 3, borderColor: DS.bg, opacity: pulseAnim }} />
        <Animated.View style={{ width: '60%', height: 28, borderRadius: radiusScale.sm, backgroundColor: DS.surfaceHigh, opacity: pulseAnim, marginTop: 12, marginBottom: 8 }} />
        <Animated.View style={{ width: '40%', height: 16, borderRadius: radiusScale.full, backgroundColor: DS.surfaceHigh, opacity: pulseAnim, marginBottom: 24 }} />
        
        <View style={{ flexDirection: 'row', gap: 16, marginBottom: 24, borderBottomWidth: 1, borderBottomColor: DS.border, paddingBottom: 12 }}>
          <Animated.View style={{ width: 60, height: 20, borderRadius: radiusScale.sm, backgroundColor: DS.surfaceHigh, opacity: pulseAnim }} />
          <Animated.View style={{ width: 60, height: 20, borderRadius: radiusScale.sm, backgroundColor: DS.surfaceHigh, opacity: pulseAnim }} />
          <Animated.View style={{ width: 60, height: 20, borderRadius: radiusScale.sm, backgroundColor: DS.surfaceHigh, opacity: pulseAnim }} />
        </View>

        <View style={{ gap: 12 }}>
          <Animated.View style={{ width: '100%', height: 60, borderRadius: radiusScale.md, backgroundColor: DS.surfaceHigh, opacity: pulseAnim }} />
          <Animated.View style={{ width: '100%', height: 60, borderRadius: radiusScale.md, backgroundColor: DS.surfaceHigh, opacity: pulseAnim }} />
          <Animated.View style={{ width: '100%', height: 60, borderRadius: radiusScale.md, backgroundColor: DS.surfaceHigh, opacity: pulseAnim }} />
        </View>
      </View>
    </View>
  );
}

const TeamProfileScreen = ({ navigation, route }) => {
  const DS = useTheme().colors;
  const styles = useThemedStyles(makeStyles);
  // The shared control language. This screen had its OWN tab pill — a lime fill
  // with DS.bg text — which is the fourth copy of a control Matches, Teams and
  // Tournaments already share. Same job, so the same control.
  const C = useThemedStyles(makeControls);
  // The control language's own colours, so the tab icon, its label and the
  // underline are all the same green — and all flip with the theme together.
  const CTL = controlColors(DS);
  const hideTabBar = useHideTabBarOnScroll();
  const tabClear = useTabBarClearance();
  const me = useCurrentUser();
  const { teamId } = route.params || {};

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);          // logo/cover upload in flight
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(null);   // the server's message when the load failed
  // The STATS chip on a team card deep-links straight to this tab; everything
  // else opens on the squad.
  const [tab, setTab] = useState(route.params?.initialTab || 'matches');

  // Add-member (by mobile number) + add-award inline forms
  const [addingMember, setAddingMember] = useState(false);
  // Link an existing app user by their registered mobile number
  const [searchPhone, setSearchPhone] = useState('');
  const [newName, setNewName] = useState('');
  const [addingByName, setAddingByName] = useState(false);
  const [searching, setSearching] = useState(false);
  const [foundUser, setFoundUser] = useState(null);
  const [awardModal, setAwardModal] = useState(false);
  const [award, setAward] = useState({ title: '', year: '', note: '' });
  // Follow + join state
  const [following, setFollowing] = useState(false);
  const [followerCount, setFollowerCount] = useState(0);
  const [joining, setJoining] = useState(false);
  // Member-management modal (role, jersey, captaincy + admin/owner/remove)
  const [manageMember, setManageMember] = useState(null);
  const [manageForm, setManageForm] = useState({ role: '', jersey: '', isCaptain: false, isViceCaptain: false });
  const [savingMember, setSavingMember] = useState(false);
  const [savingAward, setSavingAward] = useState(false);  // stops a double tap adding the award twice
  const [openingChat, setOpeningChat] = useState(false);

  const team = data?.team;
  // Admin rights come from the server: the owner plus any promoted member. This
  // gates every management control (logo, cover, edit, members, awards, gallery).
  const isAdmin = !!data?.viewerIsAdmin;
  // The caller's own membership (a player row linked to their user id) — enables
  // the self-serve "Leave team" option for members who aren't the admin.
  const myMembership = (data?.members || []).find((m) => m.userId && m.userId === me?.id);
  const sport = team?.sport || 'cricket';
  const roleFor = (r) => roleLabel(r, sport);
  const isCricket = sport === 'cricket';
  const sportIcon = sportMeta(sport).icon;
  const tabs = [
    ['matches', 'Matches', sportIcon],
    ['squad', 'Squad', 'account-group'],
    ['form', 'Stats', 'chart-line'],
    ['leaders', 'Leaderboard', 'podium'],
    ['standings', 'Standings', 'trophy-variant'],
    ['honours', 'Honours', 'medal'],
    ['gallery', 'Gallery', 'image-multiple'],
  ];
  // Derived, not a second hand-written list. It was one, and adding a tab above
  // left the swipe stepping through the old six — so the new tab existed but
  // could only be reached by tapping it, and swiping jumped over it as though
  // it weren't there.
  const TAB_KEYS = tabs.map(([key]) => key);
  // Swipe steps the tabs, as it does on every other list screen in the app.
  const tabSwipe = useFilterSwipe(TAB_KEYS, tab, setTab);

  // ── The underline ──
  // ONE indicator that slides between tabs, rather than a highlight mounted
  // inside whichever tab is active. That distinction is the whole reason the old
  // one could not animate: a view that unmounts on the tab you left and mounts
  // on the tab you arrived at has nothing to travel between, so `layout` had
  // nothing to do and the change simply snapped.
  //
  // Widths are measured rather than assumed, because these labels are words of
  // very different lengths and the bar scrolls.
  const [tabLayout, setTabLayout] = useState({});
  const lineX = useSharedValue(0);
  const lineW = useSharedValue(0);
  const linePlaced = useRef(false);
  const tabRowRef = useRef(null);

  useEffect(() => {
    const l = tabLayout[tab];
    if (!l) return;
    // Seven tabs don't fit: keep the selected one centred in the row, or a swipe
    // to Standings/Honours/Gallery lands on a tab you can't see is selected.
    tabRowRef.current?.scrollTo({ x: Math.max(0, l.x + l.width / 2 - SCREEN_W / 2), animated: linePlaced.current });
    // First placement is instant. Animating from zero would slide the underline
    // in from the left edge every time the screen opens.
    const move = (sv, to) => {
      sv.value = linePlaced.current
        ? withTiming(to, { duration: 260, easing: Easing.out(Easing.cubic) })
        : to;
    };
    move(lineX, l.x);
    move(lineW, l.width);
    linePlaced.current = true;
  }, [tab, tabLayout, lineX, lineW]);

  const lineStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: lineX.value }],
    width: lineW.value,
  }));

  // Which way the content should come in from — swiping forward should look
  // like the next tab arriving from the right, not appearing in place.
  const tabIndex = TAB_KEYS.indexOf(tab);
  const prevTabIndex = useRef(tabIndex);
  const forward = tabIndex >= prevTabIndex.current;
  useEffect(() => { prevTabIndex.current = tabIndex; }, [tabIndex]);

  const joinStatus = data?.viewerJoinStatus || 'none';
  const isOwner = joinStatus === 'owner';
  const isOutsider = joinStatus !== 'member' && joinStatus !== 'owner' && !isAdmin;
  // Team chat is for people ON the team — owner, admin, or a plain linked member.
  const canChat = isOwner || isAdmin || joinStatus === 'member';

  useLayoutEffect(() => {
    // Hidden like the rest of this stack. Unlike the profile screens this one
    // had NO back affordance of its own — it leaned entirely on the
    // navigator's — so one is drawn over the cover below.
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  const load = useCallback(async () => {
    const res = await legendsApi.getTeamProfile(teamId);
    setLoadError(res.success ? null : (res.error || 'error'));
    if (res.success) {
      setData(res.data);
      setFollowing(!!res.data.viewerIsFollowing);
      setFollowerCount(res.data.followerCount || 0);
    }
    setLoading(false);
  }, [teamId]);

  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  useEffect(() => { load(); }, [load]);

  // Coming back from Edit Team Profile — or from a squad change, or an award —
  // the screen has to show what was just saved. It loaded on mount only, so a
  // renamed team kept its old name until the screen was left and re-entered.
  // The first focus is skipped because mount already fetched.
  const firstFocus = useRef(true);
  useFocusEffect(useCallback(() => {
    if (firstFocus.current) { firstFocus.current = false; return; }
    load();
  }, [load]));

  // The dock goes while you are inside a team. This is a pushed screen with its
  // own tab strip — a cover, a name, seven tabs and a table — and the app's
  // bottom navigation floating over all of it is one bar of chrome too many.
  // Released on blur, so backing out to a tab brings it straight back.
  const lockDock = useDockLock();
  useFocusEffect(useCallback(() => {
    lockDock(true);
    return () => lockDock(false);
  }, [lockDock]));

  // ── Admin actions ──────────────────────────────────────────────────────────
  const changeImage = async (field) => {
    if (busy) return;
    setBusy(true);
    const r = await pickAndUploadImage('teams');
    if (r.url) {
      const res = await legendsApi.updateTeam(teamId, { [field]: r.url });
      if (res.success) { await load(); showToast(field === 'logoUrl' ? 'Logo updated' : 'Cover updated', 'success'); }
      else showToast(res.error || 'Save failed', 'error');
    } else if (r.error) showToast(r.error, 'error');
    setBusy(false);
  };

  // Look up a registered Local Legends user by mobile number.
  const searchUser = async () => {
    const phone = searchPhone.replace(/\D/g, '');
    if (phone.length < 8) return showToast('Enter a valid mobile number.', 'error');
    setSearching(true);
    setFoundUser(null);
    const res = await legendsApi.searchUserByPhone(phone);
    setSearching(false);
    if (res.success && res.data) setFoundUser(res.data);
    else showToast(res.error || 'No Local Legends user with that number.', 'error');
  };

  // Add the found app user to this team as a player, linked to their account.
  const addFoundMember = async () => {
    if (!foundUser) return;
    const name = `${foundUser.firstName || ''} ${foundUser.lastName || ''}`.trim() || 'Player';
    setAddingMember(true);
    const res = await legendsApi.createPlayer({ name, role: 'Player', teamId, sport: team?.sport, userId: foundUser.id });
    setAddingMember(false);
    if (res.success) { setSearchPhone(''); setFoundUser(null); await load(); showToast(`${name} added.`, 'success'); }
    else showToast(res.error || 'Failed to add member', 'error');
  };

  // Add someone who isn't on Local Legends — most of a local side. The squad
  // could only take registered users found by mobile number, so a team made
  // from Create Match could never get the squad it needs to start a match.
  const addByName = async () => {
    const name = newName.trim().replace(/\s+/g, ' ');
    if (!name) return showToast('Type the player\u2019s name', 'error');
    if (addingByName) return;
    setAddingByName(true);
    const res = await legendsApi.createPlayer({ name, role: 'Player', teamId, sport: team?.sport });
    setAddingByName(false);
    if (res.success) { setNewName(''); await load(); showToast(`${name} added.`, 'success'); }
    else showToast(res.error || 'Couldn\u2019t add that player', 'error');
  };

  const removeMember = async (player) => {
    const res = await legendsApi.deletePlayer(player.id);
    if (res.success) { await load(); showToast(`${player.name} removed.`, 'success'); }
    else showToast(res.error || 'Failed to remove', 'error');
  };

  const toggleFollow = async () => {
    const next = !following;
    setFollowing(next);
    setFollowerCount((c) => Math.max(0, c + (next ? 1 : -1)));
    const res = next ? await legendsApi.followTeam(teamId) : await legendsApi.unfollowTeam(teamId);
    if (!res.success) {   // revert on failure
      setFollowing(!next);
      setFollowerCount((c) => Math.max(0, c + (next ? -1 : 1)));
      showToast(res.error || 'Could not update', 'error');
    }
  };

  const requestJoin = async () => {
    setJoining(true);
    const res = await legendsApi.requestToJoinTeam(teamId);
    setJoining(false);
    if (res.success) { await load(); showToast('Request sent to the team admins.', 'success'); }
    else showToast(res.error || 'Could not send request', 'error');
  };

  const approveJoin = async (userId, name) => {
    const res = await legendsApi.approveTeamJoinRequest(teamId, userId);
    if (res.success) { await load(); showToast(`${name} added to the team.`, 'success'); }
    else showToast(res.error || 'Failed', 'error');
  };

  const rejectJoin = async (userId) => {
    const res = await legendsApi.rejectTeamJoinRequest(teamId, userId);
    if (res.success) await load();
    else showToast(res.error || 'Failed', 'error');
  };

  // Hand over what the row already knows so the hero paints before the career
  // request returns, the same way Rankings and the scorecard do.
  const openMember = (m) => navigation.navigate('PlayerProfile', {
    playerId: m.id,
    player: { id: m.id, name: m.name, role: m.role, team: team?.name, sport, avatarUrl: m.avatarUrl || null },
  });

  const openManage = (m) => {
    setManageForm({
      role: m.role || '', jersey: m.jerseyNumber != null ? String(m.jerseyNumber) : '',
      isCaptain: !!m.isCaptain, isViceCaptain: !!m.isViceCaptain,
    });
    setManageMember(m);
  };
  const closeManage = () => setManageMember(null);

  const saveMember = async () => {
    setSavingMember(true);
    const res = await legendsApi.updatePlayer(manageMember.id, {
      role: manageForm.role.trim() || undefined,
      jerseyNumber: manageForm.jersey === '' ? null : parseInt(manageForm.jersey, 10),
      isCaptain: manageForm.isCaptain,
      isViceCaptain: manageForm.isViceCaptain,
    });
    setSavingMember(false);
    if (res.success) { closeManage(); await load(); showToast('Member updated.', 'success'); }
    else showToast(res.error || 'Failed to save', 'error');
  };

  const transferOwner = (m) => {
    Alert.alert(
      'Transfer ownership',
      `Make ${m.name} the team owner? You'll stay on as an admin.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Transfer', style: 'destructive',
          onPress: async () => {
            const res = await legendsApi.transferTeamOwner(teamId, m.userId);
            if (res.success) { await load(); showToast(`${m.name} is now the owner.`, 'success'); }
            else showToast(res.error || 'Failed', 'error');
          },
        },
      ],
    );
  };

  const deleteTeam = () => {
    Alert.alert(
      'Delete team',
      `Permanently delete ${team?.name}? This can't be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete', style: 'destructive',
          onPress: async () => {
            const res = await legendsApi.deleteTeam(teamId);
            if (res.success) { showToast('Team deleted.', 'success'); navigation.goBack(); }
            else showToast(res.error || 'Could not delete', 'error');
          },
        },
      ],
    );
  };

  const setMemberAdmin = async (player, makeAdmin) => {
    const res = await legendsApi.setTeamMemberAdmin(teamId, player.id, makeAdmin);
    if (res.success) {
      await load();
      showToast(makeAdmin ? `${player.name} is now an admin.` : `${player.name} is no longer an admin.`, 'success');
    } else showToast(res.error || 'Failed', 'error');
  };

  const leaveTeam = () => {
    Alert.alert(
      'Leave team',
      `Leave ${team?.name}? You can be added back later.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Leave', style: 'destructive',
          onPress: async () => {
            const res = await legendsApi.leaveTeam(teamId);
            if (res.success) { showToast('You left the team.', 'success'); navigation.goBack(); }
            else showToast(res.error || 'Could not leave', 'error');
          },
        },
      ],
    );
  };

  const saveAward = async () => {
    const title = award.title.trim();
    if (!title) return showToast('Award title is required.', 'error');
    const entry = { title, year: award.year.trim() || undefined, note: award.note.trim() || undefined };
    if (savingAward) return;
    setSavingAward(true);
    try {
      const next = [...(data.awards || []), entry];
      const res = await legendsApi.updateTeam(teamId, { awards: next });
      if (res.success) {
        setAwardModal(false); setAward({ title: '', year: '', note: '' });
        await load(); showToast('Award added.', 'success');
      } else showToast(res.error || 'Failed to add award', 'error');
    } finally {
      setSavingAward(false);
    }
  };

  const removeAward = async (index) => {
    const next = (data.awards || []).filter((_, i) => i !== index);
    const res = await legendsApi.updateTeam(teamId, { awards: next });
    if (res.success) { await load(); } else showToast(res.error || 'Failed', 'error');
  };

  const addPhoto = async () => {
    if (busy) return;
    setBusy(true);
    const r = await pickAndUploadImage('gallery');
    if (r.url) {
      const res = await legendsApi.addGalleryPhoto({ url: r.url, teamId });
      if (res.success) { await load(); showToast('Photo added.', 'success'); }
      else showToast(res.error || 'Failed to add photo', 'error');
    } else if (r.error) showToast(r.error, 'error');
    setBusy(false);
  };

  const removePhoto = async (photo) => {
    const res = await legendsApi.deleteGalleryPhoto(photo.id);
    if (res.success) await load();
    else showToast(res.error || 'Failed', 'error');
  };

  const openTeamChat = async () => {
    if (openingChat) return;
    setOpeningChat(true);
    const res = await legendsApi.openTeamChat(teamId);
    setOpeningChat(false);
    if (res.success) navigation.navigate('Chat', { chatId: res.chatRoomId, chatName: res.name });
    else showToast(res.error || 'Could not open team chat', 'error');
  };

  // Above the early returns, or this screen renders a different number of hooks
  // once the team has loaded than it did while loading.
  const scrollY = useRef(new Animated.Value(0)).current;

  if (loading) {
    return <TeamProfileSkeleton DS={DS} />;
  }
  // It was a bare "Team not found." for ANY failure — no header, no back button
  // (this screen hides the stack header and draws its back arrow over the
  // cover, which isn't there without a team), no Try again. A dead end you
  // could only edge-swipe out of. Now: the standard header, and "not found"
  // only when the server said so; anything else is a failed load with retry.
  if (!team) {
    const notFound = /not found/i.test(loadError || '');
    return (
      <View style={styles.container}>
        <ScreenHeader title="Team" />
        {notFound
          ? <EmptyState icon="shield-off-outline" title="This team doesn't exist"
              subtitle="It may have been deleted, or the link is out of date." />
          : <EmptyState icon="cloud-off-outline" title="Couldn't load this team"
              subtitle="Check your connection and try again."
              action={{ label: 'Try again', icon: 'refresh', onPress: () => { setLoading(true); load(); } }} />}
      </View>
    );
  }

  // The Honours tab reads this. It sat on the line the scroll ref took, and
  // went with it — `stats` was left undefined at its one call site, which is a
  // crash the moment that tab is opened.
  const stats = data.stats || {};

  return (
    <Animated.ScrollView
      style={styles.container}
      showsVerticalScrollIndicator={false}
      onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
      scrollEventThrottle={16}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}
      {...hideTabBar}
      contentContainerStyle={{ paddingBottom: tabClear + 24 }}>

      {/* ── Cover + logo header ── */}
      <View style={styles.coverWrap}>
        {team.coverUrl
          ? <Animated.Image source={{ uri: team.coverUrl }} style={[styles.cover, {
              transform: [
                { translateY: scrollY.interpolate({ inputRange: [-200, 0, 300], outputRange: [-100, 0, 150], extrapolateRight: 'clamp' }) },
                { scale: scrollY.interpolate({ inputRange: [-200, 0, 1], outputRange: [2, 1, 1], extrapolateRight: 'clamp' }) }
              ]
            }]} />
          : <Animated.View style={[styles.cover, styles.coverEmpty, {
              transform: [
                { translateY: scrollY.interpolate({ inputRange: [-200, 0, 300], outputRange: [-100, 0, 150], extrapolateRight: 'clamp' }) },
                { scale: scrollY.interpolate({ inputRange: [-200, 0, 1], outputRange: [2, 1, 1], extrapolateRight: 'clamp' }) }
              ]
            }]} />}
        {/* Floats over the cover: without it, hiding the navigator header would
            leave this screen with no way out. */}
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" style={styles.coverBackBtn} onPress={() => navigation.goBack()} hitSlop={8}>
          <Icon name="arrow-left" size={22} color={DS.white} />
        </TouchableOpacity>
        {isAdmin && (
          <TouchableOpacity style={styles.coverEditBtn} onPress={() => changeImage('coverUrl')} disabled={busy}
            accessibilityRole="button" accessibilityLabel="Change cover photo">
            <Icon name="camera" size={16} color={DS.white} />
            <Text style={styles.coverEditTxt}>Cover</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.identityRow}>
        <TouchableOpacity
          activeOpacity={isAdmin ? 0.8 : 1}
          onPress={isAdmin ? () => changeImage('logoUrl') : undefined}
          // Only a control for an admin; for everyone else it's the crest.
          accessible={isAdmin}
          accessibilityRole={isAdmin ? 'button' : undefined}
          accessibilityLabel={isAdmin ? 'Change team logo' : undefined}
          style={styles.logoWrap}>
          {team.logoUrl
            ? <Image source={{ uri: team.logoUrl }} style={styles.logo} />
            : <View style={[styles.logo, styles.logoEmpty]}><Text style={styles.logoInitial}>{initials(team.name)}</Text></View>}
          {isAdmin && (
            <View style={styles.logoBadge}>
              {busy ? <ActivityIndicator size="small" color={DS.white} /> : <Icon name="camera" size={13} color={DS.white} />}
            </View>
          )}
        </TouchableOpacity>

        <View style={styles.identityText}>
          <View style={styles.nameRow}>
            {/* Shrinks to fit rather than truncating. A name is the one thing on
                this screen that cannot be abbreviated into meaning, and
                adjustsFontSizeToFit clips instead of shrinking on Android — so
                the size is computed from the character count (teamNameSize),
                the same helper the match cards use, with this header's own
                wider budget. */}
            <Text style={[styles.teamName, { fontSize: teamNameSize(team.name, 21, 15, 18) }]}
              numberOfLines={1}>{team.name}</Text>
            {/* The short code, beside the name it stands in for. */}
            {!!team.shortName && (
              <View style={styles.shortTag}><Text style={styles.shortTagTxt}>{team.shortName}</Text></View>
            )}
            {/* Edit belongs to the name it edits. It was a pencil-plus-"Edit"
                pill in the far corner beside Chat, which read as two equal
                actions when one of them is only for admins. */}
            {isAdmin && (
              <TouchableOpacity style={styles.nameEditBtn} onPress={() => navigation.navigate('EditTeamProfile', { teamId })}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button" accessibilityLabel="Edit team profile">
                <Icon name="pencil" size={15} color={DS.lime} />
              </TouchableOpacity>
            )}
          </View>
          <Text style={styles.teamMeta} numberOfLines={1}>
            {/* City, then whichever of state and country adds something — a team
                in "Chennai, Tamil Nadu" reads better than one in "Chennai", and
                a national side has only the country. */}
            {[team.city, team.state, team.city || team.state ? null : team.country]
              .filter(Boolean).join(', ') || (team.sport || 'cricket')}
            {'  ·  '}
            {/* The count has been here a long time with nothing behind it.
                Nested Text rather than a sibling so it stays on the same line
                as the place, which is where it has always read. */}
            <Text
              style={followerCount > 0 ? styles.teamMetaLink : null}
              suppressHighlighting
              onPress={followerCount > 0
                ? () => navigation.navigate('FollowList', { teamId, name: team.name })
                : undefined}>
              {`${followerCount} follower${followerCount === 1 ? '' : 's'}`}
            </Text>
          </Text>
          {!!team.website && (
            <TouchableOpacity accessibilityRole="button" onPress={() => Linking.openURL(/^https?:\/\//.test(team.website) ? team.website : `https://${team.website}`).catch(() => showToast('Could not open that link', 'error'))}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
              <Text style={styles.teamSite} numberOfLines={1}>
                {team.website.replace(/^https?:\/\//, '')}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.identityActions}>
          {canChat && (
            <TouchableOpacity hitSlop={8} style={styles.chatBtn} onPress={openTeamChat} disabled={openingChat}
              accessibilityRole="button" accessibilityLabel="Team chat">
              {openingChat ? <ActivityIndicator size="small" color={DS.lime} /> : <Icon name="chat-outline" size={18} color={DS.lime} />}
            </TouchableOpacity>
          )}
        </View>
      </View>

      {team.bio ? <Text style={styles.bio}>{team.bio}</Text> : null}

      {/* Founded, ground and colours. Edit Team Profile has always asked for
          these — along with state and country above — and the profile drew none
          of them, so they were typed once and never seen. Each appears only when
          it has a value, so a team that filled in nothing looks as it did. */}
      {(team.foundedYear || team.homeGround || team.colors) && (
        <View style={styles.factRow}>
          {!!team.foundedYear && (
            <View style={styles.fact}>
              <Icon name="calendar-star" size={13} color={DS.textMuted} />
              <Text style={styles.factText}>Est. {team.foundedYear}</Text>
            </View>
          )}
          {!!team.homeGround && (
            <View style={styles.fact}>
              <Icon name="stadium-variant" size={13} color={DS.textMuted} />
              <Text style={styles.factText} numberOfLines={1}>{team.homeGround}</Text>
            </View>
          )}
          {!!team.colors && (
            <View style={styles.fact}>
              <Icon name="palette-outline" size={13} color={DS.textMuted} />
              <Text style={styles.factText} numberOfLines={1}>{team.colors}</Text>
            </View>
          )}
        </View>
      )}

      {/* ── Follow / Request-to-join (for people not on the team) ── */}
      {isOutsider && (
        <View style={styles.ctaRow}>
          <Button label={following ? 'Following' : 'Follow'} icon={following ? 'heart' : 'heart-outline'}
            variant={following ? 'primary' : 'secondary'} onPress={toggleFollow} style={{ flex: 1 }}
            accessibilityState={{ selected: following }} />
          {joinStatus === 'pending' ? (
            <View style={[styles.ctaBtn, styles.ctaBtnMuted]}>
              <Icon name="clock-outline" size={16} color={DS.textMuted} />
              <Text style={[styles.ctaTxt, { color: DS.textMuted }]}>Requested</Text>
            </View>
          ) : (
            <Button label="Request to join" icon="account-plus" loading={joining} onPress={requestJoin} style={{ flex: 1 }} />
          )}
        </View>
      )}

      {/* The strip that used to sit here — Matches, Wins, Win %, Rank — is gone.
          Stats says all three of the first ones and says them better: the same
          matches and wins as figures, the same percentage as the headline, and
          a bar showing what the percentage is made of. Repeating them above the
          tabs meant the screen answered the same question twice before you had
          chosen a question.

          Rank is the one that moved rather than went. It was never in the stats
          payload, and "#3" on its own doesn't say of how many — Standings shows
          it in the table that gives it meaning, with this team's row picked out.

*/}

      {/* ── Tabs ── */}
      {/* The Pavilion filter bar, not this screen's own pill. Counts ride on the
          two tabs that have a number worth knowing before you open them. */}
      <ScrollView ref={tabRowRef} horizontal showsHorizontalScrollIndicator={false}
                  style={styles.tabRow} contentContainerStyle={[C.filterBar, { flexDirection: 'row', marginBottom: 0 }]}>
        {tabs.map(([key, label, icon]) => {
          const on = tab === key;
          const count = key === 'squad' ? (data.members || []).length
            : key === 'matches' ? (data.recentMatches || []).length : null;
          return (
          <TouchableOpacity
            key={key}
            onPress={() => setTab(key)}
            accessibilityRole="tab" accessibilityState={{ selected: on }}
            accessibilityLabel={count > 0 ? `${label}, ${count}` : label}
            onLayout={(e) => {
              const { x, width } = e.nativeEvent.layout;
              setTabLayout((m) => (m[key]?.x === x && m[key]?.width === width ? m : { ...m, [key]: { x, width } }));
            }}
            style={C.filterChip}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name={icon} size={13} color={on ? CTL.green : CTL.slate} />
              <Text style={[C.filterText, on && C.filterTextActive]}>{label}</Text>
              {count > 0 && (
                <View style={[C.filterCount, on && C.filterCountOn]}>
                  <Text style={[C.filterCountText, on && C.filterCountTextOn]}>{count}</Text>
                </View>
              )}
            </View>
          </TouchableOpacity>);
        })}

        {/* Inside the content container, so it scrolls with the tabs it marks. */}
        <Reanimated.View pointerEvents="none" style={[styles.tabUnderline, lineStyle]} />
      </ScrollView>

      {/* ── Tab content ──
          Swipe steps the tabs, the same gesture the Matches, Teams,
          Tournaments and Pavilion screens use for their filter rows. ── */}
      <GestureDetector gesture={tabSwipe}>
      {/* Keyed on the tab, so switching remounts and the entering animation
          runs. Direction-aware: swipe forward and the new tab comes in from the
          right, back and it comes from the left — which is what makes a step
          read as movement rather than a swap. */}
      <Reanimated.View style={tabSwipe.contentStyle}>
      <Reanimated.View
        key={tab}
        entering={filterEntering((forward ? 1 : -1))}
        style={styles.section}>
        {tab === 'squad' && (
          <SquadTab
            members={data.members || []} isAdmin={isAdmin} styles={styles} DS={DS}
            roleLabel={roleFor}
            addingMember={addingMember}
            newName={newName} setNewName={setNewName} addByName={addByName} addingByName={addingByName}
            searchPhone={searchPhone} setSearchPhone={setSearchPhone} searchUser={searchUser}
            searching={searching} foundUser={foundUser} setFoundUser={setFoundUser} addFoundMember={addFoundMember}
            canLeave={!!myMembership && !myMembership.isOwner} onLeave={leaveTeam}
            joinRequests={data.joinRequests || []} onApprove={approveJoin} onReject={rejectJoin}
            onOpenMember={openMember} isOwner={isOwner} onManage={openManage} onDelete={deleteTeam} />
        )}
        {tab === 'matches' && (
          <MatchesTab matches={data.recentMatches || []} teamId={teamId} navigation={navigation} styles={styles} DS={DS} />
        )}
        {/* ONE mount across both tabs, deliberately. Same component in the same
            slot means React keeps the instance when you switch, so the filters
            you set on Stats are still set on Leaderboard and neither tab
            re-fetches — one period, one format, one ground, applied to
            everything, which is the whole point of that filter row. */}
        {(tab === 'form' || tab === 'leaders') && (
          <TeamStats teamId={teamId} show={tab === 'form' ? 'stats' : 'leaderboards'} />
        )}
        {tab === 'standings' && (
          <StandingsTab rows={data.leaderboard || []} styles={styles} DS={DS} />
        )}
        {tab === 'honours' && (
          <HonoursTab
            achievements={data.achievements} awards={data.awards || []} isAdmin={isAdmin}
            styles={styles} DS={DS} onAdd={() => setAwardModal(true)} onRemove={removeAward}
            stats={stats} isCricket={isCricket} />
        )}
        {tab === 'gallery' && (
          <GalleryTab photos={data.gallery || []} isAdmin={isAdmin} styles={styles} DS={DS}
            onAdd={addPhoto} onRemove={removePhoto} busy={busy} />
        )}
      </Reanimated.View>
      </Reanimated.View>
      </GestureDetector>

      {/* ── Add-award modal ── */}
      <Modal visible={awardModal} transparent animationType="fade" onRequestClose={() => setAwardModal(false)}><KeyboardSafe>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Add Award</Text>
            <TextInput style={styles.modalInput} placeholder="Title (e.g. League Champions)"
              placeholderTextColor={DS.textMuted} value={award.title}
              onChangeText={(t) => setAward({ ...award, title: t })} autoFocus />
            <TextInput style={styles.modalInput} placeholder="Year (optional)"
              placeholderTextColor={DS.textMuted} value={award.year} keyboardType="numeric"
              onChangeText={(t) => setAward({ ...award, year: t })} />
            <TextInput style={[styles.modalInput, styles.modalArea]} placeholder="Note (optional)"
              placeholderTextColor={DS.textMuted} value={award.note} multiline
              onChangeText={(t) => setAward({ ...award, note: t })} />
            <View style={styles.modalBtns}>
              <Button label="Cancel" variant="secondary" onPress={() => setAwardModal(false)} style={{ flex: 1 }} />
              <Button label="Add" loading={savingAward} onPress={saveAward} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </KeyboardSafe></Modal>

      {/* ── Manage-member modal (role, jersey, captaincy + admin/owner/remove) ── */}
      <Modal visible={!!manageMember} transparent animationType="fade" onRequestClose={closeManage}><KeyboardSafe>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{manageMember?.name}</Text>

            <Text style={styles.fieldLabel}>Role</Text>
            {/* From the sports registry, which already knows every sport's
                roles — football has Striker/Midfielder/Defender/Goalkeeper,
                badminton has Singles/Doubles. This offered four CRICKET roles
                and was gated on isCricket, so a football squad got a "Role"
                heading with nothing under it and no way to set one at all.
                It also said "Keeper" where Find Players says "Wicketkeeper";
                one list means one word. */}
            <View style={styles.chipWrap}>
              {(getFind(sport)?.roles || []).map((r) => (
                <TouchableOpacity key={r} onPress={() => setManageForm((f) => ({ ...f, role: r }))}
                  accessibilityRole="radio" accessibilityState={{ checked: manageForm.role === r }}
                  style={[styles.roleChip, manageForm.role === r && styles.roleChipOn]}>
                  <Text style={[styles.roleChipTxt, manageForm.role === r && styles.roleChipTxtOn]}>{r}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {/* No free-text box under them any more. The chips ARE the
                vocabulary — all 18 sports in the registry carry a role list —
                and a box beneath them saying "Role" is an invitation to type
                something else. That invitation is where "Bat", "Bowl",
                "Batsman", "allrounder" and "Wicket Keeper" came from: ten
                spellings of five roles across 278 players, now folded back to
                four. Cleaning that up is worth nothing if the tap stays on. */}

            <Text style={styles.fieldLabel}>Jersey number</Text>
            <TextInput style={styles.modalInput} placeholder="e.g. 7" placeholderTextColor={DS.textMuted}
              keyboardType="number-pad" maxLength={3} value={manageForm.jersey}
              onChangeText={(t) => setManageForm((f) => ({ ...f, jersey: t.replace(/[^0-9]/g, '') }))} />

            <View style={styles.toggleRow}>
              <Text style={styles.toggleLbl}>Captain</Text>
              <Switch value={manageForm.isCaptain} trackColor={{ true: DS.lime }}
                onValueChange={(v) => setManageForm((f) => ({ ...f, isCaptain: v, isViceCaptain: v ? false : f.isViceCaptain }))} />
            </View>
            <View style={styles.toggleRow}>
              <Text style={styles.toggleLbl}>Vice-captain</Text>
              <Switch value={manageForm.isViceCaptain} trackColor={{ true: DS.lime }}
                onValueChange={(v) => setManageForm((f) => ({ ...f, isViceCaptain: v, isCaptain: v ? false : f.isCaptain }))} />
            </View>

            <View style={styles.modalBtns}>
              <Button label="Cancel" variant="secondary" onPress={closeManage} style={{ flex: 1 }} />
              <Button label="Save" loading={savingMember} onPress={saveMember} style={{ flex: 1 }} />
            </View>

            {/* Secondary admin actions */}
            {manageMember && (
              <View style={styles.manageActions}>
                {!manageMember.isOwner && !!manageMember.userId && (
                  <TouchableOpacity accessibilityRole="button" style={styles.manageAction}
                    onPress={() => { const m = manageMember; closeManage(); setMemberAdmin(m, !m.isAdmin); }}>
                    <Icon name={manageMember.isAdmin ? 'shield-off-outline' : 'shield-account-outline'} size={18} color={DS.textPrimary} />
                    <Text style={styles.manageActionTxt}>{manageMember.isAdmin ? 'Remove admin' : 'Make admin'}</Text>
                  </TouchableOpacity>
                )}
                {isOwner && !manageMember.isOwner && !!manageMember.userId && (
                  <TouchableOpacity accessibilityRole="button" style={styles.manageAction}
                    onPress={() => { const m = manageMember; closeManage(); transferOwner(m); }}>
                    <Icon name="crown-outline" size={18} color={DS.lime} />
                    <Text style={styles.manageActionTxt}>Make owner</Text>
                  </TouchableOpacity>
                )}
                {!manageMember.isOwner && (
                  <TouchableOpacity accessibilityRole="button" style={styles.manageAction}
                    onPress={() => { const m = manageMember; closeManage(); removeMember(m); }}>
                    <Icon name="account-remove-outline" size={18} color={DS.danger} />
                    <Text style={[styles.manageActionTxt, { color: DS.danger }]}>Remove from team</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
          </View>
        </View>
      </KeyboardSafe></Modal>
    </Animated.ScrollView>
  );
};

// ── Small presentational pieces ────────────────────────────────────────────────
const SquadTab = ({ members, isAdmin, styles, DS, roleLabel, addingMember, newName, setNewName, addByName, addingByName, searchPhone, setSearchPhone, searchUser, searching, foundUser, setFoundUser, addFoundMember, canLeave, onLeave, joinRequests, onApprove, onReject, onOpenMember, isOwner, onManage, onDelete }) => (
  <View>
    {/* Pending join requests — admins only. */}
    {isAdmin && joinRequests.length > 0 && (
      <View style={styles.reqBox}>
        <Text style={styles.blockLabel}>Join Requests ({joinRequests.length})</Text>
        {joinRequests.map((r) => (
          <View key={r.userId} style={styles.reqRow}>
            <View style={styles.memberAvatar}>
              {r.avatarUrl ? <Image source={{ uri: r.avatarUrl }} style={styles.reqAvatarImg} />
                : <Text style={styles.memberInitial}>{initials(r.name)}</Text>}
            </View>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={styles.memberName}>{r.name}</Text>
              {r.city ? <Text style={styles.memberRole}>{r.city}</Text> : null}
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Confirm" hitSlop={8} style={styles.reqApprove} onPress={() => onApprove(r.userId, r.name)}>
              <Icon name="check" size={18} color={DS.bg} />
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} style={styles.reqReject} onPress={() => onReject(r.userId)}>
              <Icon name="close" size={18} color={DS.textMuted} />
            </TouchableOpacity>
          </View>
        ))}
      </View>
    )}

    {isAdmin && (
      <View>
        {/* By name: a player who isn't on the app. */}
        <View style={styles.addRow}>
          <TextInput style={styles.addInput} placeholder="Add a player by name"
            placeholderTextColor={DS.textMuted} value={newName} onChangeText={setNewName}
            autoCapitalize="words" autoCorrect={false} returnKeyType="next" onSubmitEditing={addByName} blurOnSubmit={false}
            maxLength={60} accessibilityLabel="Player name" />
          <TouchableOpacity hitSlop={8} style={styles.addBtn} onPress={addByName} disabled={addingByName}
            accessibilityRole="button" accessibilityLabel="Add player">
            {addingByName ? <ActivityIndicator size="small" color={DS.bg} /> : <Icon name="plus" size={22} color={DS.bg} />}
          </TouchableOpacity>
        </View>

        {/* Or someone on the app, by their registered mobile number — linked to their account. */}
        <View style={styles.addRow}>
          <TextInput style={styles.addInput} placeholder="Or find someone on the app by mobile"
            placeholderTextColor={DS.textMuted} value={searchPhone}
            onChangeText={(t) => { setSearchPhone(t); setFoundUser(null); }}
            keyboardType="phone-pad" returnKeyType="search" onSubmitEditing={searchUser} />
          <TouchableOpacity hitSlop={8} style={[styles.addBtn, { width: 'auto', paddingHorizontal: 14 }]} onPress={searchUser} disabled={searching}
            accessibilityRole="button" accessibilityLabel="Search for this player" accessibilityState={{ busy: !!searching, disabled: !!searching }}>
            {searching ? <ActivityIndicator size="small" color={DS.bg} /> : <Icon name="magnify" size={20} color={DS.bg} />}
          </TouchableOpacity>
        </View>

        {foundUser && (
          <View style={styles.foundCard}>
            <Avatar name={`${foundUser.firstName || ''} ${foundUser.lastName || ''}`.trim() || 'Player'} uri={foundUser.avatarUrl} size={40} />
            <View style={{ flex: 1 }}>
              <Text style={styles.memberName}>{`${foundUser.firstName || ''} ${foundUser.lastName || ''}`.trim() || 'Player'}</Text>
              <Text style={styles.memberRole}>{foundUser.phone}</Text>
            </View>
            <Button label="Add" size="sm" loading={addingMember} onPress={addFoundMember} />
          </View>
        )}
      </View>
    )}
    {members.length === 0 && <Text style={styles.emptyTxt}>No members yet.</Text>}
    {members.map((m) => (
      <View key={m.id} style={styles.memberRow}>
        <TouchableOpacity style={styles.memberMain} onPress={() => onOpenMember(m)} activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={[m.name, m.jerseyNumber != null ? `number ${m.jerseyNumber}` : null,
            m.isCaptain ? 'captain' : m.isViceCaptain ? 'vice-captain' : null,
            m.isOwner ? 'owner' : m.isAdmin ? 'admin' : null, roleLabel(m.role) || null].filter(Boolean).join(', ')}>
          <View style={styles.memberAvatar}>
            {/* The face when there is one, the initials when there isn't. */}
            <Avatar name={m.name} uri={m.avatarUrl} size={40} />
            {m.jerseyNumber != null && (
              <View style={styles.jerseyBadge}><Text style={styles.jerseyTxt}>{m.jerseyNumber}</Text></View>
            )}
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.memberNameRow}>
              <Text numberOfLines={1} style={styles.memberName}>{m.name}</Text>
              {m.isCaptain && <View style={styles.capBadge}><Text style={styles.capTxt}>C</Text></View>}
              {m.isViceCaptain && <View style={styles.viceBadge}><Text style={styles.viceTxt}>VC</Text></View>}
              {m.isOwner
                ? <View style={styles.roleBadge}><Text style={styles.roleBadgeTxt}>OWNER</Text></View>
                : m.isAdmin
                  ? <View style={styles.roleBadge}><Text style={styles.roleBadgeTxt}>ADMIN</Text></View>
                  : null}
            </View>
            {/* Folded to the squad vocabulary, and blank rather than "Player" —
                the field's old default, which sits under most of the database
                and names nobody. Same rule as the scorecard's squad list. */}
            {!!roleLabel(m.role) && <Text style={styles.memberRole}>{roleLabel(m.role)}</Text>}
          </View>
        </TouchableOpacity>
        {isAdmin && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Manage ${m.name}`} onPress={() => onManage(m)}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }} style={styles.memberAction}>
            <Icon name="pencil-outline" size={19} color={DS.textMuted} />
          </TouchableOpacity>
        )}
      </View>
    ))}
    {canLeave && (
      <TouchableOpacity accessibilityRole="button" style={styles.leaveBtn} onPress={onLeave}>
        <Icon name="exit-run" size={18} color={DS.danger} />
        <Text style={styles.leaveTxt}>Leave Team</Text>
      </TouchableOpacity>
    )}
    {isOwner && (
      <TouchableOpacity accessibilityRole="button" style={styles.leaveBtn} onPress={onDelete}>
        <Icon name="trash-can-outline" size={18} color={DS.danger} />
        <Text style={styles.leaveTxt}>Delete Team</Text>
      </TouchableOpacity>
    )}
  </View>
);

const MatchesTab = ({ matches, teamId, navigation, styles, DS }) => {
  if (matches.length === 0) return <Text style={styles.emptyTxt}>No matches yet.</Text>;

  // Live first, then today's (utils/liveFirst). Groups take the order of their
  // first match, so a tournament with a live game comes to the top too.
  const grouped = {};
  for (const m of liveFirst(matches)) {
    const t = m.tournamentName || 'OTHER MATCHES';
    if (!grouped[t]) grouped[t] = [];
    grouped[t].push(m);
  }

  return (
    <View style={{ backgroundColor: DS.bg }}>
      {Object.entries(grouped).map(([tournamentName, tourneyMatches]) => (
        <View key={tournamentName} style={{ marginBottom: 12 }}>
          <View style={{ backgroundColor: DS.surface, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text numberOfLines={1} style={{ color: DS.textMuted, fontSize: typeScale.footnote.fontSize, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 }}>{tournamentName}</Text>
            <Icon name="chevron-right" size={18} color={DS.textMuted} />
          </View>
          
          {tourneyMatches.map((m, i) => {
            const isTeam1 = m.team1Id === teamId;
            const live = m.status === 'live';
            const done = m.status === 'completed';
            const scheduled = m.status === 'scheduled';
            
            // Format match label like "3rd T20I • Harare"
            let matchLabel = '';
            if (m.matchType) matchLabel += m.matchType;
            if (m.venue) matchLabel += (matchLabel ? ' • ' : '') + m.venue;
            if (!matchLabel) matchLabel = live ? 'Live now' : scheduled ? 'Scheduled' : 'Match';

            const d = m.startTime ? new Date(m.startTime) : null;
            const dateStr = fmtDate(d, { year: true });
            if (dateStr && matchLabel.indexOf(dateStr) === -1) {
                matchLabel += ` • ${dateStr}`;
            }
            
            return (
              <TouchableOpacity accessibilityRole="button" key={m.id} style={{ padding: 16, borderBottomWidth: 1, borderBottomColor: DS.border }}
                // 'Scorecard', not 'MatchInsights' — the same destination every other
                // match tap in the app resolves to (HomeScreen, MyMatchesScreen,
                // NotificationScreen, TournamentDetailScreen), live or completed alike.
                // MatchInsights had no other caller anywhere in the app; this was its
                // only route in, so nothing else is affected by retiring it here.
                onPress={() => !m.isTournamentMatchOnly && navigation.navigate('Scorecard', { matchId: m.id })}>
                
                <Text style={{ color: DS.textMuted, fontSize: typeScale.caption.fontSize, marginBottom: 12 }}>{matchLabel}</Text>
                
                {/* Team 1 Row */}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    {m.team1?.logoUrl ? <Image source={{ uri: m.team1.logoUrl }} style={{ width: 20, height: 20, borderRadius: radiusScale.full, marginRight: 8 }} />
                      : <View style={{ width: 20, height: 20, borderRadius: radiusScale.full, backgroundColor: DS.surface, marginRight: 8 }} />}
                    <Text numberOfLines={1} style={{ color: DS.textPrimary, fontSize: typeScale.subhead.fontSize, fontWeight: isTeam1 ? '700' : '400' }}>{m.team1?.name || 'TBD'}</Text>
                  </View>
                  <Text style={{ color: DS.textPrimary, fontSize: typeScale.subhead.fontSize, fontWeight: '600' }}>{m.score1 || (scheduled ? '—' : '')}</Text>
                </View>
                
                {/* Team 2 Row */}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    {m.team2?.logoUrl ? <Image source={{ uri: m.team2.logoUrl }} style={{ width: 20, height: 20, borderRadius: radiusScale.full, marginRight: 8 }} />
                      : <View style={{ width: 20, height: 20, borderRadius: radiusScale.full, backgroundColor: DS.surface, marginRight: 8 }} />}
                    <Text numberOfLines={1} style={{ color: DS.textPrimary, fontSize: typeScale.subhead.fontSize, fontWeight: !isTeam1 ? '700' : '400' }}>{m.team2?.name || 'TBD'}</Text>
                  </View>
                  <Text style={{ color: DS.textPrimary, fontSize: typeScale.subhead.fontSize, fontWeight: '600' }}>{m.score2 || (scheduled ? '—' : '')}</Text>
                </View>
                
                {/* Result or Status string */}
                <Text style={{ color: live ? DS.danger : DS.link || DS.lime, fontSize: typeScale.footnote.fontSize, fontWeight: '500' }}>
                  {m.result || (live ? 'Live' : scheduled ? (d ? fmtTime(d) : 'Scheduled') : 'No result')}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ))}
    </View>
  );
};

const StandingsTab = ({ rows, styles, DS }) => {
  if (rows.length === 0) {
    return <Text style={styles.emptyTxt}>No completed matches in this sport yet — the table starts when someone plays.</Text>;
  }
  return (
    <View>
      <View style={[styles.tableRow, styles.tableHead]}>
        <Text style={[styles.thRank]}>#</Text>
        <View style={styles.tdLogoSpacer} />
        <Text style={[styles.thTeam]}>Team</Text>
        <Text style={styles.thNum}>P</Text>
        <Text style={styles.thNum}>W</Text>
        <Text style={styles.thNum}>Win%</Text>
      </View>
      {rows.map((r, i) => (
        <React.Fragment key={r.id}>
          {/* The last row is this team's own, appended when it sits outside the
              top ten. Without a break, #10 followed by #142 reads as a table
              that lost its place rather than one that skipped ahead. */}
          {i > 0 && r.rank != null && rows[i - 1].rank != null && r.rank > rows[i - 1].rank + 1 && (
            <View style={styles.tableGap}><Text style={styles.tableGapText}>···</Text></View>
          )}
          {/* An unranked team is appended under the table it hasn't entered. */}
          {i > 0 && r.rank == null && (
            <View style={styles.tableGap}><Text style={styles.tableGapText}>NOT RANKED YET</Text></View>
          )}
        <View style={[styles.tableRow, r.isCurrent && styles.tableRowActive]}>
          <Text style={styles.tdRank}>{r.rank ?? '—'}</Text>
          {/* The crest. GET /teams/:id/profile has been sending logoUrl on every
              standings row since the leaderboard was written and this table
              never read it — so a table of clubs was a table of names. */}
          <View style={styles.tdLogo}>
            {r.logoUrl
              ? <Image source={{ uri: r.logoUrl }} style={styles.tdLogoImg} />
              : <Text style={styles.tdLogoText}>{(r.name || '?').charAt(0).toUpperCase()}</Text>}
          </View>
          <Text style={[styles.tdTeam, r.isCurrent && styles.tdTeamActive]} numberOfLines={1}>
            {r.shortName || r.name}
          </Text>
          <Text style={styles.tdNum}>{r.matches}</Text>
          <Text style={styles.tdNum}>{r.wins}</Text>
          <Text style={styles.tdNum}>{r.winRate}%</Text>
        </View>
        </React.Fragment>
      ))}
    </View>
  );
};

const HonoursTab = ({ achievements, awards, isAdmin, styles, DS, onAdd, onRemove, stats, isCricket }) => (
  <View>
    {/* Season stats — cricket shows runs/wickets; other sports show points scored. */}
    <View style={styles.honourStats}>
      {isCricket ? (
        <>
          <View style={styles.honourStat}><Text style={styles.honourStatVal}>{stats.totalRuns ?? 0}</Text><Text style={styles.honourStatLbl}>Runs</Text></View>
          <View style={styles.honourStat}><Text style={styles.honourStatVal}>{stats.totalWickets ?? 0}</Text><Text style={styles.honourStatLbl}>Wickets</Text></View>
        </>
      ) : (
        <>
          <View style={styles.honourStat}><Text style={styles.honourStatVal}>{stats.pointsScored ?? 0}</Text><Text style={styles.honourStatLbl}>Scored</Text></View>
          <View style={styles.honourStat}><Text style={styles.honourStatVal}>{stats.matches ?? 0}</Text><Text style={styles.honourStatLbl}>Played</Text></View>
        </>
      )}
      <View style={styles.honourStat}><Text style={styles.honourStatVal}>{stats.squadSize ?? 0}</Text><Text style={styles.honourStatLbl}>Squad</Text></View>
    </View>

    {achievements ? (
      <View style={styles.achieveCard}>
        <Text style={styles.blockLabel}>Achievements</Text>
        <Text style={styles.achieveTxt}>{achievements}</Text>
      </View>
    ) : null}

    <View style={styles.blockHeader}>
      <Text style={styles.blockLabel}>Awards</Text>
      {isAdmin && (
        <TouchableOpacity accessibilityRole="button" style={styles.smallAdd} onPress={onAdd}>
          <Icon name="plus" size={14} color={DS.bg} /><Text style={styles.smallAddTxt}>Add</Text>
        </TouchableOpacity>
      )}
    </View>
    {awards.length === 0 && <Text style={styles.emptyTxt}>No awards yet.</Text>}
    {awards.map((a, i) => (
      <View key={i} style={styles.awardRow}>
        <Icon name="trophy" size={20} color={DS.lime} style={{ marginRight: 10 }} />
        <View style={{ flex: 1 }}>
          <Text style={styles.awardTitle}>{a.title}{a.year ? ` · ${a.year}` : ''}</Text>
          {a.note ? <Text style={styles.awardNote}>{a.note}</Text> : null}
        </View>
        {isAdmin && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" onPress={() => onRemove(i)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Icon name="close-circle-outline" size={20} color={DS.textMuted} />
          </TouchableOpacity>
        )}
      </View>
    ))}
  </View>
);

const GalleryTab = ({ photos, isAdmin, styles, DS, onAdd, onRemove, busy }) => {
  const size = (SCREEN_W - 32 - GALLERY_GAP * (GALLERY_COLS - 1)) / GALLERY_COLS;
  const [viewer, setViewer] = useState(null);   // index of the open photo, or null
  return (
    <View>
      {isAdmin && (
        <Button label="Add photo" icon="image-plus" variant="secondary" loading={busy} onPress={onAdd} fullWidth
          style={{ marginBottom: 12 }} />
      )}
      {photos.length === 0 && <Text style={styles.emptyTxt}>No photos yet.</Text>}
      <View style={styles.galleryGrid}>
        {photos.map((p, i) => (
          <View key={p.id} style={{ width: size, height: size, marginBottom: GALLERY_GAP }}>
            <TouchableOpacity activeOpacity={0.85} onPress={() => setViewer(i)} style={{ flex: 1 }}
              accessibilityRole="imagebutton" accessibilityLabel={`Photo ${i + 1} of ${photos.length}${p.caption ? `: ${p.caption}` : ''}`}>
              <Image source={{ uri: p.url }} style={styles.galleryImg} />
            </TouchableOpacity>
            {isAdmin && (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Remove photo" hitSlop={8} style={styles.galleryDel} onPress={() => onRemove(p)}>
                <Icon name="close" size={13} color={DS.white} />
              </TouchableOpacity>
            )}
          </View>
        ))}
      </View>

      {/* Full-screen swipeable viewer */}
      <Modal visible={viewer !== null} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <View style={styles.viewerOverlay}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" style={styles.viewerClose} onPress={() => setViewer(null)} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
            <Icon name="close" size={26} color={DS.white} />
          </TouchableOpacity>
          <ScrollView
            horizontal pagingEnabled showsHorizontalScrollIndicator={false}
            contentOffset={{ x: (viewer || 0) * SCREEN_W, y: 0 }}>
            {photos.map((p) => (
              <View key={p.id} style={styles.viewerPage}>
                <Image source={{ uri: p.url }} style={styles.viewerImg} resizeMode="contain" />
                {p.caption ? <Text style={styles.viewerCaption}>{p.caption}</Text> : null}
              </View>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
};

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  center: { justifyContent: 'center', alignItems: 'center' },
  muted: { color: DS.textMuted, fontSize: typeScale.subhead.fontSize },

  coverWrap: { height: 150, backgroundColor: DS.surfaceHigh, overflow: 'hidden' },
  coverBackBtn: {
    position: 'absolute', left: 12, top: 48,
    width: 36, height: 36, borderRadius: radiusScale.full,
    alignItems: 'center', justifyContent: 'center',
    // Dark scrim so the arrow reads on a light cover photo too.
    backgroundColor: DS.overlay,
  },
  cover: { width: '100%', height: 150 },
  coverEmpty: { backgroundColor: DS.surfaceHigh },
  // Same row as the back arrow (top 48, 36 tall). At top 12 it sat in the status
  // bar, over the clock/battery, and fought it for taps.
  coverEditBtn: {
    position: 'absolute', right: 12, top: 48, height: 36, flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: DS.overlay, paddingHorizontal: 12, borderRadius: radiusScale.full,
  },
  coverEditTxt: { color: DS.white, fontSize: type.caption.fontSize, fontWeight: '700' },

  identityRow: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 16, marginTop: -34 },
  logoWrap: { width: 84, height: 84 },
  logo: { width: 84, height: 84, borderRadius: radiusScale.full, borderWidth: 3, borderColor: DS.bg, backgroundColor: DS.surfaceHigh },
  logoEmpty: { alignItems: 'center', justifyContent: 'center' },
  logoInitial: { fontSize: typeScale.title1.fontSize, fontWeight: '900', color: DS.lime },
  logoBadge: {
    position: 'absolute', right: 0, bottom: 2, width: 26, height: 26, borderRadius: radiusScale.full,
    backgroundColor: DS.lime, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: DS.bg,
  },
  identityText: { flex: 1, marginLeft: 12, marginBottom: 4 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nameEditBtn: { padding: 2 },
  shortTag: {
    paddingHorizontal: 7, paddingVertical: 2, borderRadius: radiusScale.sm,
    backgroundColor: DS.surfaceHighest, borderWidth: 1, borderColor: DS.border,
  },
  shortTagTxt: { fontSize: type.micro.fontSize, fontWeight: '900', color: DS.textVariant, letterSpacing: 0.8 },
  teamSite: { fontSize: typeScale.caption.fontSize, fontWeight: '700', color: DS.lime, marginTop: 3 },
  teamName: { fontSize: typeScale.title3.fontSize, fontWeight: '900', color: DS.textPrimary, flexShrink: 1 },
  teamMeta: { fontSize: typeScale.footnote.fontSize, color: DS.textMuted, marginTop: 2 },
  identityActions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  chatBtn: {
    width: 34, height: 34, borderRadius: radiusScale.full, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: DS.lime,
  },
  bio: { color: DS.textVariant, fontSize: typeScale.callout.fontSize, lineHeight: 20, paddingHorizontal: 16, marginTop: 12 },
  factRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, marginTop: 10 },
  fact: {
    flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '48%',
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: radiusScale.full,
    backgroundColor: DS.surfaceHigh, borderWidth: 1, borderColor: DS.border,
  },
  factText: { fontSize: typeScale.caption.fontSize, fontWeight: '700', color: DS.textVariant, flexShrink: 1 },

  ctaRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, marginTop: 14 },
  ctaBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 11, borderRadius: radiusScale.md, borderWidth: 1, borderColor: DS.lime,
  },
  ctaBtnActive: { backgroundColor: DS.lime },
  ctaBtnMuted: { borderColor: DS.faint, backgroundColor: DS.surfaceHigh },
  ctaBtnPrimary: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 11, borderRadius: radiusScale.md, backgroundColor: DS.lime,
  },
  ctaTxt: { fontSize: typeScale.callout.fontSize, fontWeight: '800', color: DS.lime },

  tabRow: { marginTop: 16 },
  // Sits on the bar's own hairline. `left: 0` with translateX doing the moving,
  // so the position animates on the native driver rather than through layout.
  tabUnderline: {
    position: 'absolute', left: 0, bottom: 0, height: 2,
    borderRadius: radiusScale.xs, backgroundColor: controlColors(DS).green,
  },

  section: { paddingHorizontal: 16, paddingTop: 16 },
  emptyTxt: { color: DS.textMuted, fontSize: typeScale.callout.fontSize, paddingVertical: 24, textAlign: 'center' },

  // Squad
  memberMain: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  reqBox: {
    backgroundColor: DS.surface, borderRadius: radiusScale.lg, padding: 14, marginBottom: 16,
    borderWidth: 1, borderColor: DS.faint,
  },
  reqRow: { flexDirection: 'row', alignItems: 'center', paddingTop: 12 },
  reqAvatarImg: { width: 40, height: 40, borderRadius: radiusScale.full },
  reqApprove: { width: 34, height: 34, borderRadius: radiusScale.full, backgroundColor: DS.lime, alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  reqReject: { width: 34, height: 34, borderRadius: radiusScale.full, backgroundColor: DS.surfaceHighest, alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  addRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  foundCard: {
    flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, marginBottom: 14,
    borderRadius: radiusScale.md, backgroundColor: DS.surfaceHigh, borderWidth: 1, borderColor: DS.faint,
  },
  addInput: {
    flex: 1, backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.md, paddingHorizontal: 14, paddingVertical: 11,
    fontSize: typeScale.subhead.fontSize, color: DS.textPrimary,
  },
  addBtn: { width: 46, borderRadius: radiusScale.md, backgroundColor: DS.lime, alignItems: 'center', justifyContent: 'center' },
  memberRow: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 11,
    borderBottomWidth: 1, borderBottomColor: DS.faint,
  },
  memberAvatar: {
    width: 40, height: 40, borderRadius: radiusScale.full,
    alignItems: 'center', justifyContent: 'center', marginRight: 12,
    // The photo fills this circle absolutely, so it has to be clipped to it —
    // and the jersey badge sits outside, which is why it stays visible.
    overflow: 'visible',
  },
  memberAvatarImg: { width: 40, height: 40, borderRadius: radiusScale.full },
  memberInitial: { color: DS.white, fontWeight: '800', fontSize: type.callout.fontSize },
  jerseyBadge: {
    position: 'absolute', bottom: -2, right: -2, minWidth: 18, height: 18, borderRadius: radiusScale.full, paddingHorizontal: 3,
    backgroundColor: DS.surfaceHighest, borderWidth: 1.5, borderColor: DS.bg, alignItems: 'center', justifyContent: 'center',
  },
  jerseyTxt: { fontSize: type.micro.fontSize, fontWeight: '900', color: DS.textPrimary },
  capBadge: { width: 18, height: 18, borderRadius: radiusScale.full, backgroundColor: DS.lime, alignItems: 'center', justifyContent: 'center' },
  capTxt: { fontSize: type.micro.fontSize, fontWeight: '900', color: DS.bg },
  viceBadge: { paddingHorizontal: 5, height: 18, borderRadius: radiusScale.full, backgroundColor: DS.surfaceHighest, alignItems: 'center', justifyContent: 'center' },
  viceTxt: { fontSize: type.micro.fontSize, fontWeight: '900', color: DS.lime },
  memberNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  memberName: { color: DS.textPrimary, fontSize: typeScale.subhead.fontSize, fontWeight: '600' },
  memberRole: { color: DS.textMuted, fontSize: typeScale.caption.fontSize, marginTop: 2 },
  teamMetaLink: { color: DS.lime, fontWeight: '700' },
  memberAction: { paddingLeft: 10 },
  roleBadge: { backgroundColor: DS.surfaceHighest, paddingHorizontal: 7, paddingVertical: 2, borderRadius: radiusScale.sm },
  roleBadgeTxt: { fontSize: type.micro.fontSize, fontWeight: '900', letterSpacing: 0.8, color: DS.lime },
  leaveBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    marginTop: 20, paddingVertical: 13, borderRadius: radiusScale.md,
    borderWidth: 1, borderColor: DS.danger,
  },
  leaveTxt: { color: DS.danger, fontSize: typeScale.callout.fontSize, fontWeight: '800' },

  // Matches

  // Form / performers

  // Standings
  tableRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: DS.faint },
  tableHead: { borderBottomWidth: 1.5, borderBottomColor: DS.surfaceHighest },
  tableRowActive: { backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.sm },
  thRank: { width: 26, fontSize: typeScale.micro.fontSize, fontWeight: '800', color: DS.textMuted },
  thTeam: { flex: 1, fontSize: typeScale.micro.fontSize, fontWeight: '800', color: DS.textMuted },
  thNum: { width: 46, textAlign: 'center', fontSize: typeScale.micro.fontSize, fontWeight: '800', color: DS.textMuted },
  tdRank: { width: 26, fontSize: typeScale.callout.fontSize, fontWeight: '800', color: DS.textPrimary },
  tableGap: { alignItems: 'center', paddingVertical: 2 },
  tableGapText: { fontSize: type.micro.fontSize, fontWeight: '800', color: DS.textMuted, letterSpacing: 1.4 },
  tdLogo: {
    width: 22, height: 22, borderRadius: radiusScale.full, marginRight: 8,
    backgroundColor: DS.surfaceHighest, alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  tdLogoImg: { width: 22, height: 22 },
  tdLogoText: { fontSize: type.micro.fontSize, fontWeight: '800', color: DS.textVariant },
  tdLogoSpacer: { width: 22, marginRight: 8 },
  tdTeam: { flex: 1, fontSize: typeScale.callout.fontSize, color: DS.textPrimary },
  tdTeamActive: { fontWeight: '900', color: DS.lime },
  tdNum: { width: 46, textAlign: 'center', fontSize: typeScale.callout.fontSize, color: DS.textVariant, fontVariant: ['tabular-nums'] },

  // Honours
  honourStats: { flexDirection: 'row', backgroundColor: DS.surface, borderRadius: radiusScale.lg, paddingVertical: 14, marginBottom: 16, borderWidth: 1, borderColor: DS.faint },
  honourStat: { flex: 1, alignItems: 'center' },
  honourStatVal: { fontSize: typeScale.headline.fontSize, fontWeight: '900', color: DS.textPrimary },
  honourStatLbl: { fontSize: typeScale.micro.fontSize, color: DS.textMuted, marginTop: 3, fontWeight: '600' },
  achieveCard: { backgroundColor: DS.surface, borderRadius: radiusScale.lg, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: DS.faint },
  blockLabel: { fontSize: typeScale.footnote.fontSize, fontWeight: '800', color: DS.textMuted, letterSpacing: 0.5, textTransform: 'uppercase' },
  achieveTxt: { color: DS.textPrimary, fontSize: typeScale.callout.fontSize, lineHeight: 21, marginTop: 8 },
  blockHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  smallAdd: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: DS.lime, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radiusScale.lg },
  smallAddTxt: { color: DS.bg, fontSize: typeScale.caption.fontSize, fontWeight: '800' },
  awardRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: DS.faint },
  awardTitle: { color: DS.textPrimary, fontSize: typeScale.subhead.fontSize, fontWeight: '700' },
  awardNote: { color: DS.textMuted, fontSize: typeScale.caption.fontSize, marginTop: 2 },

  // Gallery
  galleryAdd: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    borderWidth: 1.5, borderColor: DS.lime, borderStyle: 'dashed', borderRadius: radiusScale.md,
    paddingVertical: 14, marginBottom: 14,
  },
  galleryAddTxt: { color: DS.lime, fontSize: typeScale.callout.fontSize, fontWeight: '700' },
  galleryGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  galleryImg: { width: '100%', height: '100%', borderRadius: radiusScale.md, backgroundColor: DS.surfaceHigh },
  galleryDel: {
    position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: radiusScale.full,
    backgroundColor: DS.overlay, alignItems: 'center', justifyContent: 'center',
  },
  viewerOverlay: { flex: 1, backgroundColor: fixed.blackA(0.95), justifyContent: 'center' },
  viewerClose: {
    position: 'absolute', top: 44, right: 20, zIndex: 10, width: 40, height: 40, borderRadius: radiusScale.full,
    backgroundColor: fixed.whiteA(0.15), alignItems: 'center', justifyContent: 'center',
  },
  viewerPage: { width: SCREEN_W, alignItems: 'center', justifyContent: 'center' },
  viewerImg: { width: SCREEN_W, height: '80%' },
  viewerCaption: { position: 'absolute', bottom: 60, color: DS.white, fontSize: type.callout.fontSize, paddingHorizontal: 24, textAlign: 'center' },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: DS.overlay, justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalCard: { backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.xl, padding: 22, width: '100%' },
  modalTitle: { fontSize: typeScale.title3.fontSize, fontWeight: '800', color: DS.textPrimary, marginBottom: 16 },
  modalInput: { backgroundColor: DS.surfaceLow, borderRadius: radiusScale.md, padding: 13, marginBottom: 12, fontSize: typeScale.subhead.fontSize, color: DS.textPrimary },
  modalArea: { height: 70, textAlignVertical: 'top' },
  modalBtns: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 4 },
  modalCancel: { paddingHorizontal: 18, paddingVertical: 11, borderRadius: radiusScale.md, backgroundColor: DS.surfaceHighest },
  modalCancelTxt: { color: DS.textMuted, fontWeight: '700', fontSize: typeScale.callout.fontSize },
  modalConfirm: { paddingHorizontal: 20, paddingVertical: 11, borderRadius: radiusScale.md, backgroundColor: DS.lime, minWidth: 76, alignItems: 'center' },
  modalConfirmTxt: { color: DS.bg, fontWeight: '800', fontSize: typeScale.callout.fontSize },
  fieldLabel: { fontSize: typeScale.caption.fontSize, fontWeight: '800', color: DS.textMuted, letterSpacing: 0.4, textTransform: 'uppercase', marginBottom: 8, marginTop: 4 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  roleChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radiusScale.lg, backgroundColor: DS.surfaceLow, borderWidth: 1, borderColor: DS.faint },
  roleChipOn: { backgroundColor: DS.lime, borderColor: DS.lime },
  roleChipTxt: { fontSize: typeScale.caption.fontSize, fontWeight: '700', color: DS.textVariant },
  roleChipTxtOn: { color: DS.bg },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  toggleLbl: { fontSize: typeScale.subhead.fontSize, fontWeight: '600', color: DS.textPrimary },
  manageActions: { borderTopWidth: 1, borderTopColor: DS.faint, marginTop: 14, paddingTop: 8 },
  manageAction: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  manageActionTxt: { fontSize: typeScale.subhead.fontSize, fontWeight: '600', color: DS.textPrimary },
});

export default TeamProfileScreen;

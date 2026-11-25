// FollowListScreen — who follows a player, and what that player follows.
//
// One screen with two tabs rather than two screens, because the two lists are
// the same question asked in opposite directions and you switch between them
// constantly. The tab row is the shared L2 `segment` from theme/controls: this
// is a view-mode toggle over one set of data, which is exactly what a segment
// is for, and it keeps the app to one control per idea.
//
// The two directions do NOT hold the same thing. A follower is an ACCOUNT — a
// person, who may or may not have a player row behind them. What you follow is
// PLAYERS and TEAMS. The backend keeps them as two routes for that reason and
// this screen keeps them as two lists, sectioned; flattening them into one
// stream would need a shape that fits neither.
import { useState, useCallback, useEffect } from 'react';
import { View, StyleSheet, FlatList, RefreshControl, TouchableOpacity, StatusBar } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import legendsApi from '../services/LegendsApi';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { roleLabel } from '../utils/squadOrder';
import { showToast } from '../components/Toast';
import { useCurrentUser } from '../utils/currentUser';

import ScreenHeader from '../components/ScreenHeader';
import EmptyState from '../components/EmptyState';
import { AppText, Avatar, Button, Skeleton, Tabs } from '../components/ui';
import { radius, space } from '../theme/tokens';

// `followsBack` is about the SUBJECT of the list, not the viewer: the row and
// the subject follow each other. It was labelled "Follows you", which was only
// true on your own list — on anyone else's it named the wrong person.
// "Mutual" is right in both tabs and on every list.
function Mutual() {
  const DS = useTheme().colors;
  return (
    <View style={{ paddingHorizontal: space.xs + 2, paddingVertical: 1, borderRadius: radius.xs, backgroundColor: DS.surfaceHighest }}>
      <AppText variant="micro" tone="muted" upper>Mutual</AppText>
    </View>
  );
}

export default function FollowListScreen({ route, navigation }) {
  // A team is followers-only: nothing follows on a team's behalf, so the segment
  // collapses to a single heading rather than showing a "Following" tab that
  // could only ever read zero.
  const { playerId, teamId, name: subjectName, initialTab } = route.params || {};
  const isTeam = !!teamId;
  const { colors: DS, isDark } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const meUser = useCurrentUser();

  const [tab, setTab] = useState(initialTab === 'following' && !teamId ? 'following' : 'followers');
  const [followers, setFollowers] = useState(null);   // null = not loaded yet
  const [following, setFollowing] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const [loadError, setLoadError] = useState(false);
  const load = useCallback(async () => {
    // Both at once. Each is one short list, and fetching the other tab only on
    // tap makes the counts on the segment appear late — which is the moment the
    // row is least useful, since the count is why you would switch.
    if (isTeam) {
      const f = await legendsApi.getTeamFollowers(teamId);
      setLoadError(!f.success);
      if (f.success) setFollowers(f.data);
      setFollowing({ count: 0, players: [], teams: [], linked: true });
      return;
    }
    const [f, g] = await Promise.all([
      legendsApi.getPlayerFollowers(playerId),
      legendsApi.getPlayerFollowing(playerId),
    ]);
    // A failed fetch kept "loading" true for ever (it was "nothing arrived yet"),
    // or showed "No followers yet". Rows already on screen stay.
    setLoadError(!f.success || !g.success);
    if (f.success) setFollowers(f.data);
    if (g.success) setFollowing(g.data);
  }, [isTeam, teamId, playerId]);

  useEffect(() => { load(); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  // Follow / unfollow straight from a follower row, so following someone back
  // does not need a trip through their profile.
  const toggleFollow = useCallback(async (row) => {
    if (!row.playerId || busyId) return;
    setBusyId(row.playerId);
    const next = !row.following;
    setFollowers((prev) => prev && {
      ...prev,
      followers: prev.followers.map((r) => (r.playerId === row.playerId ? { ...r, following: next } : r)),
    });
    const res = await legendsApi.toggleFollowPlayer(row.playerId);
    if (res.success) {
      showToast(res.following ? `Following ${row.name}` : `Unfollowed ${row.name}`, 'success');
      // The Following tab now disagrees with the server, and it is one cheap
      // request away from agreeing again. Not on a team list: there is no
      // Following tab there, and playerId is undefined, so this would be a
      // request to /players/undefined/following that could only 404.
      if (!isTeam) {
        legendsApi.getPlayerFollowing(playerId).then((g) => { if (g.success) setFollowing(g.data); });
      }
    } else {
      setFollowers((prev) => prev && {
        ...prev,
        followers: prev.followers.map((r) => (r.playerId === row.playerId ? { ...r, following: !next } : r)),
      });
      showToast('Could not update follow', 'error');
    }
    setBusyId(null);
  }, [busyId, playerId, isTeam]);

  const openPlayer = (id, nm) => id && navigation.navigate('PlayerProfile', { playerId: id, player: { id, name: nm } });
  const openTeam = (id) => id && navigation.navigate('TeamProfile', { teamId: id });

  const loading = followers === null && following === null && !loadError;

  const followerRow = ({ item }) => {
    // Your own row never offers a Follow button — you cannot follow yourself —
    // and an account with no player row behind it has nothing to follow yet.
    const isMe = !!meUser?.id && item.userId === meUser.id;
    return (
      <View style={styles.row}>
        {/* The row opens the profile; the Follow button sits BESIDE it, not
            inside it — a touchable inside a touchable is one element to a
            screen reader, and the button inside it can't be reached. */}
        <TouchableOpacity style={styles.rowMain} activeOpacity={item.playerId ? 0.8 : 1} disabled={!item.playerId}
          onPress={() => openPlayer(item.playerId, item.name)}
          accessibilityRole={item.playerId ? 'button' : undefined}
          accessibilityLabel={`${item.name}${item.followsBack ? ', mutual' : ''}${item.playerId ? '' : ', no player profile yet'}`}>
          <Avatar uri={item.avatarUrl} name={item.name} size={44} />
          <View style={{ flex: 1, gap: 2 }}>
            <View style={styles.nameRow}>
              <AppText variant="subhead" weight="700" numberOfLines={1} style={{ flexShrink: 1 }}>{item.name}</AppText>
              {item.followsBack && <Mutual />}
            </View>
            {!item.playerId && <AppText variant="caption" weight="400" tone="muted" numberOfLines={1}>No player profile yet</AppText>}
          </View>
        </TouchableOpacity>
        {!!item.playerId && !isMe && (
          <Button size="sm" variant={item.following ? 'secondary' : 'primary'}
            label={item.following ? 'Following' : 'Follow'}
            loading={busyId === item.playerId} onPress={() => toggleFollow(item)}
            accessibilityLabel={item.following ? `Following ${item.name}. Double tap to unfollow` : `Follow ${item.name}`}
            accessibilityState={{ selected: !!item.following, busy: busyId === item.playerId }} />
        )}
      </View>
    );
  };

  const followingRow = ({ item }) => (
    <TouchableOpacity
      style={styles.row}
      activeOpacity={0.8}
      onPress={() => (item.kind === 'team' ? openTeam(item.id) : openPlayer(item.id, item.name))}
      accessibilityRole="button"
      accessibilityLabel={`${item.name}${item.sub ? `, ${item.sub}` : ''}${item.followsBack ? ', mutual' : ''}`}>
      <Avatar uri={item.avatarUrl || item.logoUrl} name={item.name} size={44} shape={item.kind === 'team' ? 'rounded' : undefined} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={styles.nameRow}>
          <AppText variant="subhead" weight="700" numberOfLines={1} style={{ flexShrink: 1 }}>{item.name}</AppText>
          {item.followsBack && <Mutual />}
        </View>
        {!!item.sub && <AppText variant="caption" weight="400" tone="muted" numberOfLines={1}>{item.sub}</AppText>}
      </View>
      <Icon name="chevron-right" size={20} color={DS.textMuted} />
    </TouchableOpacity>
  );

  // Players and teams in one list, each behind its own header, so the sections
  // stay legible without two scroll views fighting each other.
  const followingRows = [
    ...((following?.players || []).map((p) => ({
      ...p, kind: 'player',
      sub: [roleLabel(p.role, p.sport), p.team].filter(Boolean).join(' · '),
    }))),
    ...((following?.teams || []).map((t) => ({ ...t, kind: 'team', sub: 'Team' }))),
  ];

  const empty = (icon, title, sub) => (
    <EmptyState icon={icon} title={title} subtitle={sub} />
  );

  const isFollowers = tab === 'followers';

  return (
    <View style={styles.root}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={DS.bg} />

      <ScreenHeader
        title={subjectName || 'Player'}
        subtitle={isTeam ? 'Followers' : 'Followers and following'} />

      {/* The count rides in the label. (theme/controls' segment drew two flat
          bars here with a count bubble as a second child; the Tabs primitive
          takes one label per item.) A team has followers only. */}
      <View style={styles.segRow}>
        <Tabs variant="segmented" value={tab} onChange={setTab}
          items={(isTeam ? [['followers', 'Followers', followers?.count]]
            : [['followers', 'Followers', followers?.count], ['following', 'Following', following?.count]])
            .map(([key, label, count]) => ({ key, label: count != null ? `${label} · ${count}` : label }))} />
      </View>

      {loading ? (
        <Skeleton.List rows={8} avatar={44} />
      ) : (
        <FlatList
          data={isFollowers ? (followers?.followers || []) : followingRows}
          keyExtractor={(item) => (isFollowers ? item.userId : `${item.kind}-${item.id}`)}
          renderItem={isFollowers ? followerRow : followingRow}
          contentContainerStyle={styles.listPad}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}
          // Both routes cap at 200 with no paging. Saying so beats a list that
          // silently stops — the reader has no other way to tell the difference
          // between "that is everyone" and "that is the first 200".
          ListFooterComponent={(isFollowers ? (followers?.followers || []) : followingRows).length >= 200
            ? <AppText variant="caption" tone="muted" align="center" style={{ paddingVertical: space.lg + 2 }}>Showing the most recent 200.</AppText>
            : null}
          ListEmptyComponent={loadError
            ? <EmptyState icon="cloud-off-outline" title="Couldn't load this list" subtitle="Check your connection and try again."
                action={{ label: 'Try again', icon: 'refresh', onPress: onRefresh }} />
            : isFollowers
            ? empty('account-group-outline', 'No followers yet',
                isTeam
                  ? `Nobody follows ${subjectName || 'this team'} yet. Following a team puts its matches in your circle.`
                  : `Nobody follows ${subjectName || 'this player'} yet. Following someone puts their matches in your circle.`)
            // An unclaimed player row — one added to a squad by somebody else,
            // never signed into — follows nothing, and that is a different fact
            // from an empty list.
            : following?.linked === false
              ? empty('account-question-outline', 'No account linked',
                  'This player has not been claimed by an account yet, so they do not follow anyone.')
              : empty('account-heart-outline', 'Not following anyone',
                  'Players and teams you follow show up here, and their matches appear in your circle.')}
        />
      )}
    </View>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  root: { flex: 1, backgroundColor: DS.bg },
  segRow: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm, flexGrow: 0, flexShrink: 0 },
  listPad: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space['3xl'], flexGrow: 1 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm + 3,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: DS.surfaceHighest,
  },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 3 },
});

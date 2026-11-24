import { useState, useCallback } from 'react';
import { View, StyleSheet, FlatList, TouchableOpacity, RefreshControl } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import legendsApi from '../services/LegendsApi';
import { useCurrentUser } from '../utils/currentUser';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import PlayerAvatar from '../components/PlayerAvatar';
import { useDockLock } from '../components/AutoHideTabBar';

import EmptyState from '../components/EmptyState';
import { AppText, Skeleton } from '../components/ui';
import ScreenHeader from '../components/ScreenHeader';
import { radius, space } from '../theme/tokens';
import { fmtAgo } from '../utils/format';
// Rooms are grouped by where the conversation came from. ChatRoom.type carries
// it: 'scout' for a Scout connection, 'team' for a squad room, 'tournament' for
// a tournament entry. Anything else falls into Direct.
//
// Scout and tournament rooms BOTH used to save as 'direct', so they were
// indistinguishable — that's fixed at the two creation sites, but rooms created
// before the fix keep the old value and land in Direct.
const GROUPS = [
  { key: 'scout', label: 'Scout', icon: 'telescope' },
  { key: 'team', label: 'Teams', icon: 'account-group-outline' },
  { key: 'tournament', label: 'Tournaments', icon: 'trophy-outline' },
  { key: 'direct', label: 'Direct', icon: 'message-outline' },
];

export default function ChatsScreen({ navigation }) {
  // The dock stands down here: the chat list is its own screen with its own tabs,
  // opened from the header rather than from the dock.
  // Released on blur, so leaving brings it straight back.
  const lockDock = useDockLock();
  useFocusEffect(useCallback(() => {
    lockDock(true);
    return () => lockDock(false);
  }, [lockDock]));

  const DS = useTheme().colors;
  // Measured, not the hardcoded 52 this header used to clear the status bar
  // with — see the same fix in ChatScreen.
  const styles = useThemedStyles(makeStyles);
  const me = useCurrentUser();
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // A failed load used to read as "No chats yet". Kept rooms stay on screen;
  // the error face only replaces an empty list.
  const [loadError, setLoadError] = useState(false);
  const load = useCallback(async () => {
    const res = await legendsApi.getChatRooms();
    setLoadError(!res.success);
    if (res.success) setRooms(res.data);
  }, []);

  // Reload on focus, not just on mount — coming back from a thread should clear
  // that room's unread badge rather than leave a stale count on screen.
  useFocusEffect(useCallback(() => {
    let alive = true;
    setLoading(true);
    load().finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [load]));

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  // One flat list with section headers, so the whole thing scrolls as a unit and
  // FlatList still virtualises. Empty groups contribute nothing.
  const data = [];
  GROUPS.forEach((g) => {
    const inGroup = g.key === 'direct'
      ? rooms.filter((r) => !GROUPS.some((x) => x.key !== 'direct' && x.key === r.type))
      : rooms.filter((r) => r.type === g.key);
    if (!inGroup.length) return;
    const unread = inGroup.reduce((n, r) => n + (r.unreadCount || 0), 0);
    data.push({ kind: 'header', id: `h-${g.key}`, label: g.label, icon: g.icon, count: inGroup.length, unread });
    inGroup.forEach((r) => data.push({ kind: 'room', id: r.id, room: r }));
  });

  // Who you're talking to. A two-person room reads better as the other person's
  // name than as the room's own title.
  const counterpart = (room) => {
    const others = (room.members || []).filter((m) => m.userId !== me?.id);
    return others.length === 1 ? others[0].user : null;
  };

  const renderItem = ({ item }) => {
    if (item.kind === 'header') {
      return (
        <View style={styles.groupHead} accessibilityRole="header"
          accessibilityLabel={`${item.label}, ${item.count}${item.unread ? `, ${item.unread} unread` : ''}`}>
          <Icon name={item.icon} size={14} color={DS.textMuted} />
          <AppText variant="micro" tone="muted" upper>{item.label}</AppText>
          <AppText variant="micro" tone="muted" tabular style={{ flex: 1 }}>{item.count}</AppText>
          {item.unread > 0 && <View style={styles.groupDot} />}
        </View>
      );
    }

    const r = item.room;
    const other = counterpart(r);
    const name = other ? `${other.firstName} ${other.lastName || ''}`.trim() : r.name;
    const unread = r.unreadCount || 0;
    const preview = r.lastMessage
      ? `${r.lastMessage.senderId === me?.id ? 'You: ' : ''}${r.lastMessage.text}`
      : 'No messages yet';

    return (
      <TouchableOpacity
        style={styles.row}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={`${name}${unread ? `, ${unread} unread` : ''}. ${preview}. ${fmtAgo(r.lastActivityAt)}`}
        onPress={() => navigation.navigate('Chat', { chatId: r.id, chatName: name, chatType: r.type })}>
        <PlayerAvatar name={name || '?'} avatarUrl={other?.avatarUrl} size={44} />
        <View style={styles.rowMain}>
          <View style={styles.rowTop}>
            <AppText variant="subhead" weight={unread > 0 ? '800' : '600'} numberOfLines={1} style={{ flex: 1 }}>{name}</AppText>
            <AppText variant="caption" tone={unread > 0 ? 'accent' : 'muted'} tabular>{fmtAgo(r.lastActivityAt)}</AppText>
          </View>
          {/* A Scout room is named after the listing, so when the row already
              shows the person, the room name is the context line. */}
          {other && r.name && r.name !== name
            ? <AppText variant="caption" tone="muted" numberOfLines={1}>{r.name}</AppText>
            : null}
          <AppText variant="footnote" tone={unread > 0 ? 'primary' : 'secondary'} weight={unread > 0 ? '600' : undefined} numberOfLines={1}>{preview}</AppText>
        </View>
        {unread > 0 && (
          <View style={styles.badge}>
            <AppText variant="micro" weight="900" color={DS.onLime} allowFontScaling={false}>{unread > 99 ? '99+' : unread}</AppText>
          </View>
        )}
      </TouchableOpacity>
    );
  };

  const totalUnread = rooms.reduce((n, r) => n + (r.unreadCount || 0), 0);

  // The standard header (was a bespoke bar with its own back button and badge).
  const header = <ScreenHeader title="Chats" subtitle={totalUnread > 0 ? `${totalUnread} unread` : undefined} />;

  if (loading && !rooms.length) {
    return (
      <View style={styles.container}>
        {header}
        <Skeleton.List rows={8} avatar={48} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
    {header}
    <FlatList
      style={styles.container}
      data={data}
      keyExtractor={(i) => i.id}
      renderItem={renderItem}
      contentContainerStyle={[styles.list, { paddingBottom: space.lg }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}
      ListEmptyComponent={
        loadError ? (
          <EmptyState icon="cloud-off-outline" title="Couldn't load your chats" subtitle="Check your connection and try again."
            action={{ label: 'Try again', icon: 'refresh', onPress: () => { setLoading(true); load().finally(() => setLoading(false)); } }} />
        ) : (
          <EmptyState icon="message-outline" title="No chats yet" subtitle="Connect with someone on Scout, or join a team." />
        )
      }
    />
    </View>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  list: { paddingHorizontal: space.lg, paddingTop: space.sm },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2, paddingTop: space.lg + 2, paddingBottom: space.sm },
  groupDot: { width: 7, height: 7, borderRadius: radius.full, backgroundColor: DS.lime },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md - 1, minHeight: 64 },
  rowMain: { flex: 1, minWidth: 0, gap: 2 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  badge: {
    minWidth: 22, height: 22, borderRadius: radius.full, paddingHorizontal: space.xs + 2,
    backgroundColor: DS.lime, alignItems: 'center', justifyContent: 'center',
  },
});

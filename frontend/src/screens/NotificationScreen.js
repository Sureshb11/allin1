import { useTheme, useThemedStyles } from "../theme/ThemeContext";import { useState, useEffect, useLayoutEffect, useCallback, useMemo } from 'react';
import { View, StyleSheet, SectionList, Pressable, RefreshControl, StatusBar } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useDockLock } from '../components/AutoHideTabBar';
import legendsApi from '../services/LegendsApi';
// The header's bell badge reads the same number this screen does — kept in
// step here rather than left to expire on the next focus, so walking back out
// of a read notification does not leave a stale count behind you.
import { setUnreadCount, bumpUnreadCount } from '../utils/unreadCount';
import { HeaderAction } from '../components/ScreenHeader';








import { showToast } from '../components/Toast';
import EmptyState from '../components/EmptyState';
import { AppText, Skeleton } from '../components/ui';
import { radius, space } from '../theme/tokens';
import { dayGroup, fmtAgo } from '../utils/format';
const NotificationScreen = ({ navigation }) => {const DS = useTheme().colors;const styles = useThemedStyles(makeStyles);
  // The dock stands down here: a full-screen list you open, read and leave — there
  // is nothing to navigate sideways to from it.
  // Released on blur, so leaving brings it straight back.
  const lockDock = useDockLock();
  useFocusEffect(useCallback(() => {
    lockDock(true);
    return () => lockDock(false);
  }, [lockDock]));

  const [notifications, setNotifications] = useState([]);
  const [refreshing, setRefreshing] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: true,
      headerBackVisible: true,
      headerTitle: 'Notifications',
    });
  }, [navigation]);

  // True unread count from the server — the loaded page alone would
  // undercount once there are more unread than fit in one page.
  const [serverUnread, setServerUnread] = useState(0);
  // The server has always paged this route — it returns a nextCursor and caps
  // `limit` server-side — and the client only ever asked for the first page. A
  // notification older than the most recent 30 was simply unreachable.
  const [cursor, setCursor] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  // First load and a failed one are their own states: the empty list used to
  // say "You're all caught up!" while it was still loading, or had failed.
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {loadNotifications();}, []);

  const loadNotifications = async () => {
    try {
      const response = await legendsApi.getNotifications();
      setLoadError(!response.success);   // keep rows already on screen
      if (response.success) {
        setNotifications(response.data);
        setCursor(response.nextCursor);
        setServerUnread(response.unread ?? 0);
        setUnreadCount(response.unread ?? 0);
      }
    } catch (error) {setLoadError(true);} finally
    {setRefreshing(false);setLoading(false);}
  };

  // One page at a time as you reach the end. Guarded on `loadingMore` because
  // onEndReached fires repeatedly during a fast scroll, and on `cursor` being
  // null, which is how the server says there is nothing after this.
  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const response = await legendsApi.getNotifications({ cursor });
      if (response.success) {
        // Appended by id rather than blindly concatenated: a notification
        // arriving between two page fetches shifts the window, and the same row
        // can come back on both pages — which React answers with a duplicate-key
        // warning and a row rendered twice.
        setNotifications((prev) => {
          const seen = new Set(prev.map((n) => n.id));
          return [...prev, ...response.data.filter((n) => !seen.has(n.id))];
        });
        setCursor(response.nextCursor);
      }
    } finally { setLoadingMore(false); }
  };

  const handleRefresh = () => {setRefreshing(true);setCursor(null);loadNotifications();};

  const markAsRead = async (notificationId) => {
    try {
      const response = await legendsApi.markNotificationAsRead(notificationId);
      if (response.success) {
        setNotifications(notifications.map((notif) =>
        notif.id === notificationId ? { ...notif, read: true } : notif
        ));
        // keep the server-derived badge in step with what the user just read
        if (!notifications.find((n) => n.id === notificationId)?.read) {
          setServerUnread((c) => Math.max(0, c - 1));
          bumpUnreadCount(-1);
        }
      }
    } catch (error) {console.log('Error marking notification as read:', error);}
  };

  const markAllAsRead = async () => {
    try {
      const response = await legendsApi.markAllNotificationsAsRead();
      if (response.success) {
        setNotifications(notifications.map((notif) => ({ ...notif, read: true })));
        setServerUnread(0);
        setUnreadCount(0);
        showToast('All notifications marked as read', 'success');
      }
    } catch (error) {showToast('Failed to mark notifications as read', 'error');}
  };

  const getNotificationIcon = (type) => {
    switch (type) {
      case 'match':return { icon: 'cricket', fg: DS.lime };
      case 'reminder':return { icon: 'timer-outline', fg: DS.warn };   // was DS.warning, which doesn't exist
      case 'achievement':return { icon: 'trophy', fg: DS.medalGold };
      case 'tournament':return { icon: 'trophy-variant', fg: DS.lime };
      case 'social':return { icon: 'account-group', fg: DS.success };
      case 'system':return { icon: 'cog-outline', fg: DS.textMuted };
      case 'like':return { icon: 'heart', fg: DS.live };
      case 'comment':return { icon: 'comment-text-outline', fg: DS.lime };
      case 'follow':return { icon: 'account-plus', fg: DS.lime };
      case 'chat':return { icon: 'message-text', fg: DS.lime };
      default:return { icon: 'bell-outline', fg: DS.lime };
    }
  };

  // Where a tap goes. Kept in step with utils/notificationRoute deliberately:
  // when the two disagreed, one notification opened two different screens
  // depending on whether you tapped it in the app or in the system tray.
  // null = nowhere, and the row then shows no chevron rather than promising one.
  const targetFor = (item) => {
    const d = item.data || {};
    if (d.tournamentId) return ['TournamentDetail', { tournamentId: d.tournamentId }];
    if (d.matchId) return ['Scorecard', { matchId: d.matchId }];
    // Unclaimed rows carry no playerId, so the tap stays put rather than
    // opening a profile screen with nothing behind it.
    if (item.type === 'follow' && d.playerId) return ['PlayerProfile', { playerId: d.playerId }];
    if (d.listingId) return ['LookingFor'];
    if (d.chatId) return ['Chat', { chatId: d.chatId, chatName: d.chatName || 'Chat' }];
    if (d.teamId) return ['TeamProfile', { teamId: d.teamId }];
    if (item.type === 'achievement') return ['BadgeDetail'];
    return null;
  };

  // One compact row: what it's about, what happened, when. The per-row "Mark as
  // read" button and the 10pt uppercase type label are gone — opening a row
  // reads it, and "Mark all read" is in the header.
  const renderNotificationItem = ({ item }) => {
    const { icon, fg } = getNotificationIcon(item.type);
    const target = targetFor(item);
    const when = fmtAgo(item.createdAt);
    return (
      <Pressable
        style={({ pressed }) => [styles.row, !item.read && styles.rowUnread, pressed && { opacity: 0.7 }]}
        accessibilityRole={target ? 'button' : undefined}
        accessibilityLabel={`${item.read ? '' : 'Unread. '}${item.title}. ${item.message || ''} ${when}`}
        onPress={() => {
          if (!item.read) markAsRead(item.id);
          if (target) navigation.navigate(...target);
        }}>
        <View style={[styles.iconContainer, { backgroundColor: DS.surfaceHighest }]}>
          <Icon name={icon} size={20} color={fg} />
        </View>
        <View style={{ flex: 1 }}>
          <View style={styles.titleRow}>
            <AppText variant="subhead" weight={item.read ? '600' : '800'} numberOfLines={2} style={{ flex: 1 }}>
              {item.title}
            </AppText>
            <AppText variant="caption" tone={item.read ? 'muted' : 'accent'} tabular>{when}</AppText>
          </View>
          {!!item.message && (
            <AppText variant="footnote" tone="secondary" numberOfLines={2} style={{ marginTop: space.xxs }}>{item.message}</AppText>
          )}
        </View>
        <View style={styles.trail}>
          {!item.read && <View style={styles.unreadDot} />}
          {!!target && <Icon name="chevron-right" size={20} color={DS.textMuted} />}
        </View>
      </Pressable>);

  };

  // Today · Yesterday · This week · Earlier, in the server's newest-first order.
  const sections = useMemo(() => {
    const out = [];
    for (const n of notifications) {
      const g = dayGroup(n.createdAt);
      if (!out.length || out[out.length - 1].title !== g) out.push({ title: g, data: [] });
      out[out.length - 1].data.push(n);
    }
    return out;
  }, [notifications]);

  const unreadCount = Math.max(serverUnread, notifications.filter((n) => !n.read).length);

  // Title, unread count and Mark all read live in the shared stack header
  // (this screen used to repeat "Notifications" in a second row under it).
  useLayoutEffect(() => {
    navigation.setOptions({
      headerSubtitle: unreadCount > 0 ? `${unreadCount} unread` : undefined,
      headerRight: unreadCount > 0
        ? () => <HeaderAction icon="check-all" label="Mark all read" onPress={markAllAsRead} />
        : undefined,
    });
  }, [navigation, unreadCount]);

  return (
    <View style={styles.container}>
      <StatusBar barStyle={DS.mode === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={DS.surfaceLow} />

      <SectionList
        sections={sections}
        renderItem={renderNotificationItem}
        renderSectionHeader={({ section }) => (
          <AppText variant="caption" weight="800" tone="muted" upper accessibilityRole="header" style={styles.sectionHeader}>
            {section.title}
          </AppText>
        )}
        stickySectionHeadersEnabled={false}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={DS.lime} />}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListFooterComponent={loadingMore ? <Skeleton.List rows={2} /> : null}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
        loading ? <Skeleton.List rows={8} /> :
        loadError ?
        <EmptyState icon="cloud-off-outline" title="Couldn't load notifications" subtitle="Check your connection and try again."
          action={{ label: 'Try again', icon: 'refresh', onPress: () => { setLoading(true); loadNotifications(); } }} /> :
        <EmptyState icon="bell-off-outline" title="No notifications" subtitle="You're all caught up!" />
        } />
      
    </View>);

};

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  listContent: { paddingBottom: space.xl },
  sectionHeader: { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm },
  row: {
    flexDirection: 'row', alignItems: 'flex-start', gap: space.md, minHeight: 64,
    paddingVertical: space.md, paddingHorizontal: space.lg,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: DS.border,
  },
  rowUnread: { backgroundColor: DS.tintAccent },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  iconContainer: { width: 40, height: 40, borderRadius: radius.md, justifyContent: 'center', alignItems: 'center' },
  trail: { alignItems: 'center', justifyContent: 'center', gap: space.xs, alignSelf: 'center', minWidth: 20 },
  unreadDot: { width: 8, height: 8, borderRadius: radius.full, backgroundColor: DS.lime },
});

export default NotificationScreen;
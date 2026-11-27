import React, { useState } from 'react';
import { View, TouchableOpacity, StyleSheet, Image, Platform } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { useCurrentUser } from '../utils/currentUser';
import { useUnreadCount } from '../utils/unreadCount';
import { useUnreadChats } from '../utils/unreadChats';
import BrandLogo from './BrandLogo';
import HexAvatar from './HexAvatar';
import ExploreMenu from './ExploreMenu';
import { Text } from 'react-native';
import { type as typeScale, radius as radiusScale, fixed } from '../theme/tokens';

// Unread badges: wide enough for their digits, and not scaled with the text
// size — a 17pt pill holding "51" at 1.2× read "5…". The bell's and the chat
// button's accessibility labels already say the full count.
const badgeLabel = (n) => (n > 99 ? '99+' : String(n));
// Sized for 11pt digits (the text floor); at 17pt the box clipped them.
const badgeWidth = (n) => ({ minWidth: [19, 19, 26, 32][badgeLabel(n).length] || 32 });

export default function AppHeader({ transparent = false }) {
  const navigation = useNavigation();
  const { colors: DS, isDark } = useTheme();
  // The header clears the status bar itself.
  //
  // topBar had a flat paddingTop of 16, which only works while the app draws
  // BELOW the status bar. PavilionScreen sets <StatusBar translucent />, and
  // that is a global, imperative setting on Android — it stays applied after
  // that screen goes away. So the moment Pavilion had mounted once (it is the
  // neighbour of "You", and the pager renders neighbours), every screen started
  // drawing under the clock, and a 16pt header went with it.
  //
  // Pavilion was the only one of the four screens using this header that padded
  // for the inset, from the outside. Owning it here fixes the other three and
  // means the header sits right whatever the status bar is doing.
  const insets = useSafeAreaInsets();
  const unread = useUnreadCount();
  const unreadChats = useUnreadChats();
  const [exploreOpen, setExploreOpen] = useState(false);

  return (
    <>
    <View style={[styles.topBar, {
      paddingTop: insets.top + 12,
      borderBottomColor: isDark ? 'transparent' : DS.border,
      borderBottomWidth: isDark ? 0 : 1,
      backgroundColor: transparent ? 'transparent' : DS.surfaceLow,
      ...(isDark && !transparent ? {
        shadowColor: fixed.shadow, shadowOpacity: 0.4, shadowRadius: 8,
        shadowOffset: { width: 0, height: 4 }, elevation: 6,
      } : {}),
    }]}>
      {/* Brand Logo - Matches Feeds screen */}
      <TouchableOpacity accessibilityRole="button" 
        activeOpacity={1} 
        disabled={!__DEV__}
        onLongPress={() => {
          if (__DEV__) {
            try { navigation.navigate('BallLab'); } catch (e) {}
          }
        }}
      >
        <BrandLogo />
      </TouchableOpacity>

      {/* Right Icons */}
      <View style={styles.topActions}>
        {/* No "+" here: the dock's centre button is the one create action
            (CreateSheet — Post is one of its choices). */}

        {/* Explore — the secondary features (marketplace, news, coaching…)
            that had no way in. Here so it's on every tab. */}
        <TouchableOpacity hitSlop={8} onPress={() => setExploreOpen(true)}
          accessibilityRole="button" accessibilityLabel="Explore more features">
          <Icon name="view-grid-outline" size={23} color={DS.textPrimary} />
        </TouchableOpacity>

        {/* Chats — sits next to notifications because it's the same kind of
            thing: something waiting for you. Shared header, so every screen
            using it gets the entry point, not just Scout. */}
        <TouchableOpacity hitSlop={8} onPress={() => navigation.navigate('Chats', undefined, { pop: true })}
          accessibilityRole="button"
          accessibilityLabel={unreadChats > 0
            ? `Chats, ${unreadChats} conversation${unreadChats === 1 ? '' : 's'} waiting`
            : 'Chats'}>
          <Icon name="chat-outline" size={24} color={DS.textPrimary} />
          {/* Conversations waiting, not messages: twenty in one room is still
              one room to open. Same badge as the bell beside it. */}
          {unreadChats > 0 && (
            <View style={[styles.badge, badgeWidth(unreadChats), { backgroundColor: DS.live, borderColor: transparent ? 'transparent' : DS.surfaceLow }]}>
              <Text style={styles.badgeTxt} allowFontScaling={false}>{badgeLabel(unreadChats)}</Text>
            </View>
          )}
        </TouchableOpacity>

        {/* Notifications, with the count the server has always returned and
            nothing ever drew. Capped at 99+: the badge sits on a 24pt icon and
            a four-digit number would be wider than the bell it belongs to. */}
        <TouchableOpacity hitSlop={8} onPress={() => navigation.navigate('Notification', undefined, { pop: true })}
          accessibilityRole="button"
          accessibilityLabel={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}>
          <Icon name="bell-outline" size={24} color={DS.textPrimary} />
          {unread > 0 && (
            <View style={[styles.badge, badgeWidth(unread), { backgroundColor: DS.live, borderColor: transparent ? 'transparent' : DS.surfaceLow }]}>
              <Text style={styles.badgeTxt} allowFontScaling={false}>{badgeLabel(unread)}</Text>
            </View>
          )}
        </TouchableOpacity>

      </View>
    </View>
    {/* Outside the row: the bar is space-between, so even an empty child would shift the icons. */}
    <ExploreMenu visible={exploreOpen} onClose={() => setExploreOpen(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  // Sits on the bell's top-right corner, overlapping it the way every unread
  // badge does. The border is the header's own colour, so the badge reads as
  // lifted off the icon rather than fused to it.
  badge: {
    position: 'absolute', top: -6, right: -8,
    minWidth: 19, height: 19, borderRadius: radiusScale.full, borderWidth: 2,
    paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center',
  },
  badgeTxt: { color: fixed.white, fontSize: typeScale.micro.fontSize, fontWeight: '900', fontVariant: ['tabular-nums'] },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    // paddingTop is set inline from the safe-area inset — a constant here would
    // be silently overridden, which is how you end up debugging a number that
    // never applied.
    paddingBottom: 10,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
  },
  avatar: {
    width: 26,
    height: 26,
    borderRadius: radiusScale.full,
  },
});

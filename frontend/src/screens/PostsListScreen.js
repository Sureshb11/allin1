// PostsListScreen — a list of posts with a source: the ones you bookmarked, or
// the ones a player has written.
//
// One screen, two routes. The two lists differ by which request fills them and
// what an empty one means; everything else — the card, liking, commenting,
// sharing, saving, opening an author — is identical, and a second screen would
// have been a second copy of all of it, drifting the first time one was fixed.
//
// Sport-scoped, like every other post surface: it shows saves for the sport the
// Arena is currently on, so switching sport shows that sport's saves rather than
// one undivided pile. It follows getSelectedSport() and draws no sport control of
// its own — switching sport belongs to the Arena picker and the Profile dock.
import { useState, useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { View, StyleSheet, FlatList, RefreshControl, StatusBar, Share } from 'react-native';
import legendsApi from '../services/LegendsApi';
import { showToast } from '../components/Toast';
import { getSelectedSport } from '../utils/selectedSport';
import { getSport } from '../sports';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { useHideTabBarOnScroll, useTabBarClearance } from '../components/AutoHideTabBar';
import PostCard from '../components/PostCard';
import FeedSkeleton from '../components/FeedSkeleton';
import CommentsSheet from '../components/CommentsSheet';
// The API returns posts FLAT (authorName, authorAvatar, …). <PostCard> wants the
// nested `author` shape, so everything goes through the shared mapper — rendering
// a raw API post is what blanked the home feed once already.
import { mapPost } from '../components/FeedShared';

import ScreenHeader from '../components/ScreenHeader';
import EmptyState from '../components/EmptyState';
import { space } from '../theme/tokens';

// Module scope, so FlatList gets the same component every render.
const Separator = () => <View style={{ height: space.md + 2 }} />;

export default function PostsListScreen({ route, navigation }) {
  // `mode` decides the source. Defaulting to 'saved' keeps the SavedPosts route
  // working without params, which is how Profile has always opened it.
  const { mode = 'saved', playerId, name: subjectName } = route?.params || {};
  const isSaved = mode !== 'player';
  const { colors: DS, isDark } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const hideTabBar = useHideTabBarOnScroll();
  const tabClear = useTabBarClearance();

  // A player's posts are scoped to THEIR sport, not to whichever Arena you
  // happen to be in: the count on their profile is scoped that way, and the two
  // disagreeing is how you get "6 posts" opening a list of 2. The saved list has
  // no subject, so it follows the selected sport as it always has.
  const sportId = route?.params?.sport || getSelectedSport().sport?.id || 'cricket';
  const sport = getSport(sportId);

  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [activePost, setActivePost] = useState(null);

  const load = useCallback(async () => {
    const res = isSaved
      ? await legendsApi.getSavedPosts(sportId)
      : await legendsApi.getPlayerPosts(playerId, sportId);
    setLoadError(!res.success);   // a failed load isn't "Nothing saved yet"; keep posts on screen
    if (res.success) setPosts((res.data || []).map(mapPost));
  }, [isSaved, playerId, sportId]);

  useFocusEffect(useCallback(() => {
    // Reload on every focus, not just on mount: unsaving from the feed has to be
    // reflected here when you come back, and this list is short.
    load().finally(() => setLoading(false));
  }, [load]));

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const toggleLike = useCallback(async (id) => {
    const res = await legendsApi.likePost(id);
    if (res.success) {
      setPosts((prev) => prev.map((p) => (p.id === id ? { ...p, liked: res.liked, likes: res.likes } : p)));
    } else showToast(res.error || 'Couldn’t like the post', 'error');   // it failed silently
  }, []);

  // Unsaving drops the row ONLY on the saved list, which IS the saved set —
  // leaving a now-unsaved post in it would be lying about what is saved. On a
  // player's posts, unsaving just flips the bookmark: the post still belongs
  // there, and removing it would look like it had been deleted.
  const toggleSave = useCallback(async (post) => {
    const res = await legendsApi.toggleSavePost(post.id);
    if (!res.success) { showToast(res.error || 'Couldn’t update your saved posts', 'error'); return; }
    if (isSaved && !res.saved) {
      let at = -1;
      setPosts((prev) => { at = prev.findIndex((p) => p.id === post.id); return prev.filter((p) => p.id !== post.id); });
      // Cheap to reverse, so offer to: save it again and put it back where it was.
      // 5s, the app's time for an Undo (it was 2.6s — gone before most people read it).
      showToast('Removed from saved', 'info', 5000, {
        haptic: false,
        action: { label: 'Undo', onPress: async () => {
          const again = await legendsApi.toggleSavePost(post.id);
          if (!again.success || !again.saved) { showToast(again.error || 'Couldn’t save it again', 'error'); return; }
          setPosts((prev) => { const next = [...prev]; next.splice(Math.max(0, Math.min(at, next.length)), 0, { ...post, saved: true }); return next; });
        } },
      });
    } else setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, saved: res.saved } : p)));
  }, [isSaved]);

  // Same rule as the feed: gone immediately, restored to its own position if
  // the server refuses.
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

  const sharePost = useCallback((post) => {
    Share.share({ message: `${post.author?.name || 'A player'} on Local Legends: ${post.caption || ''}`.trim() });
  }, []);

  const addComment = useCallback(async (text) => {
    if (!activePost) return;
    // request() throws on a failed send; this was unhandled, so the comment just
    // vanished with no word.
    let res;
    try {
      res = await legendsApi.request(`/posts/${activePost.id}/comments`, { method: 'POST', body: { text } });
    } catch (e) {
      showToast(e?.message || 'Couldn’t post your comment', 'error');
      return;
    }
    if (res?.comment) {
      setPosts((prev) => prev.map((p) => (p.id === activePost.id
        ? { ...p, comments: [...(p.comments || []), res.comment], commentCount: (p.commentCount || 0) + 1 }
        : p)));
    }
  }, [activePost]);

  return (
    <View style={styles.root}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={DS.bg} />

      <ScreenHeader
        title={isSaved ? 'Saved posts' : (subjectName || 'Posts')}
        subtitle={isSaved ? (sport?.name || 'Cricket') : `${sport?.name || 'Cricket'} posts`} />

      <FlatList
        style={styles.feed}
        contentContainerStyle={[styles.feedContent, { paddingBottom: space.lg + tabClear }]}
        data={posts}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}
        showsVerticalScrollIndicator={false}
        {...hideTabBar}
        renderItem={({ item }) => (
          <PostCard
            post={item}
            onLike={toggleLike}
            onShare={sharePost}
            onComment={setActivePost}
            onSave={toggleSave}
            onDelete={deletePost}
            onAuthor={(po) => navigation.navigate('PlayerProfile', {
              playerId: po.authorPlayerId, player: { id: po.authorPlayerId, name: po.author?.name },
            })}
          />
        )}
        ItemSeparatorComponent={Separator}
        ListEmptyComponent={loading ? <FeedSkeleton DS={DS} /> : loadError ? (
          <EmptyState icon="cloud-off-outline" title="Couldn't load posts" subtitle="Check your connection and try again."
            action={{ label: 'Try again', icon: 'refresh', onPress: onRefresh }} />
        ) : (
          <EmptyState icon={isSaved ? 'bookmark-outline' : 'image-multiple-outline'}
            title={isSaved ? 'Nothing saved yet' : 'No posts yet'}
            subtitle={isSaved
              ? `Tap the bookmark under any ${(sport?.name || 'cricket').toLowerCase()} post to save it here.`
              : `${subjectName || 'This player'} hasn't posted in ${(sport?.name || 'cricket').toLowerCase()} yet.`}
            action={isSaved ? { label: 'Go to the feed', onPress: () => navigation.navigate('HomeTab', { screen: 'Feed' }) } : undefined} />
        )}
      />

      <CommentsSheet post={activePost} onClose={() => setActivePost(null)} onAdd={addComment} />
    </View>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  root: { flex: 1, backgroundColor: DS.bg },
  feed: { flex: 1 },
  feedContent: { paddingHorizontal: space.lg, paddingTop: space.md + 2, flexGrow: 1 },
});

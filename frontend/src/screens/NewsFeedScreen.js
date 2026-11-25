// News — stories for the sport you're in (Explore → News).
//
// A card shows the headline and summary; tapping it opens the full story in
// place (and again to close). The body was fetched and never shown — there was
// no way to read past a 140-character snippet that always ended in "…".
import React, { useState, useEffect, useLayoutEffect, useCallback } from 'react';
import { View, StyleSheet, FlatList, RefreshControl, TouchableOpacity, LayoutAnimation } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import legendsApi from '../services/LegendsApi';
import { getSelectedSport } from '../utils/selectedSport';
import { getSport } from '../sports';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import EmptyState from '../components/EmptyState';
import { AppText, Avatar, Skeleton } from '../components/ui';
import { radius, space } from '../theme/tokens';
import { fmtAgo, plural } from '../utils/format';
import useReducedMotion from '../utils/useReducedMotion';
import { haptic } from '../utils/haptics';

const readMinutes = (text) => Math.max(1, Math.ceil(String(text || '').trim().split(/\s+/).filter(Boolean).length / 200));

function NewsCard({ item, open, onToggle }) {
  const DS = useTheme().colors;
  const styles = useThemedStyles(makeStyles);
  const hasMore = !!item.body && item.body.trim() !== item.summary.trim();
  return (
    <TouchableOpacity style={styles.card} activeOpacity={0.85} onPress={hasMore ? onToggle : undefined} disabled={!hasMore}
      accessibilityRole={hasMore ? 'button' : undefined}
      accessibilityState={hasMore ? { expanded: open } : undefined}
      accessibilityLabel={`${item.category}. ${item.title}. ${fmtAgo(item.createdAt)}, ${item.minutes} minute read`}
      accessibilityHint={hasMore ? (open ? 'Closes the story' : 'Opens the full story') : undefined}>
      <View style={styles.cardTop}>
        <View style={styles.catPill}>
          <AppText variant="micro" tone="accent" upper>{item.category}</AppText>
        </View>
        <AppText variant="caption" tone="muted" tabular>{fmtAgo(item.createdAt)}</AppText>
      </View>

      <AppText variant="headline" numberOfLines={open ? undefined : 3}>{item.title}</AppText>
      {!!item.summary && !open && (
        <AppText variant="footnote" weight="400" tone="secondary" numberOfLines={3}>{item.summary}</AppText>
      )}
      {open && <AppText variant="body" tone="secondary">{item.body}</AppText>}

      <View style={styles.footer}>
        <Avatar name={item.author} size={24} />
        <AppText variant="caption" tone="secondary" numberOfLines={1} style={{ flex: 1 }}>{item.author}</AppText>
        <AppText variant="caption" tone="muted" tabular>{item.minutes} min read</AppText>
        {hasMore && <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color={DS.textMuted} />}
      </View>
    </TouchableOpacity>
  );
}

export default function NewsFeedScreen({ navigation }) {
  const DS = useTheme().colors;
  const styles = useThemedStyles(makeStyles);
  const reduceMotion = useReducedMotion();
  const sportId = getSelectedSport().sport?.id || 'cricket';
  const sportName = getSport(sportId)?.name || 'Cricket';
  const [news, setNews] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [openId, setOpenId] = useState(null);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: true,
      headerBackVisible: true,
      // It said "Cricket News" on every sport.
      headerTitle: `${sportName} news`,
      headerSubtitle: news.length ? plural(news.length, 'story', 'stories') : undefined,
    });
  }, [navigation, news.length, sportName]);

  const loadNews = useCallback(async () => {
    try {
      const res = await legendsApi.getCricketNews(sportId);
      setLoadError(!res.success);   // keep stories already on screen
      if (res.success) {
        setNews((res.data || []).map((item) => {
          const body = String(item.body || '');
          // "…" only when the summary really is cut short.
          const summary = item.summary || (body.length > 160 ? `${body.slice(0, 160).trimEnd()}…` : body);
          return {
            id: item.id, title: item.title, summary, body,
            category: item.category || 'General',
            createdAt: item.createdAt,
            author: item.author || 'Local Legends',
            minutes: readMinutes(body || summary),
          };
        }));
      }
    } catch { setLoadError(true); }
    finally { setLoading(false); }
  }, [sportId]);

  useEffect(() => { loadNews(); }, [loadNews]);

  const onRefresh = async () => { setRefreshing(true); await loadNews(); setRefreshing(false); };

  const toggle = (id) => {
    haptic.tick();
    if (!reduceMotion) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpenId((cur) => (cur === id ? null : id));
  };

  if (loading) {
    return <View style={styles.container}><Skeleton.List card rows={4} avatar={0} /></View>;
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={news}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}
        renderItem={({ item }) => <NewsCard item={item} open={openId === item.id} onToggle={() => toggle(item.id)} />}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={loadError
          ? <EmptyState icon="cloud-off-outline" title="Couldn't load the news" subtitle="Check your connection and try again."
              action={{ label: 'Try again', icon: 'refresh', onPress: onRefresh }} />
          : <EmptyState icon="newspaper-variant-outline" title="No news yet"
              subtitle={`Check back soon for ${sportName.toLowerCase()} updates.`} />}
      />
    </View>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  list: { padding: space.lg, gap: space.md, flexGrow: 1 },
  card: {
    backgroundColor: DS.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: DS.border,
    padding: space.lg, gap: space.sm,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  catPill: { borderRadius: radius.full, paddingHorizontal: space.sm + 2, paddingVertical: space.xxs, backgroundColor: DS.tintAccent },
  footer: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingTop: space.xs },
});

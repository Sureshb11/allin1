// Marketplace (Explore → Marketplace): gear and services for the sport you're
// in, two to a row, with search and category filters. Sell is the header's "+"
// (it adds to the list you're looking at).
import React, { useState, useEffect, useLayoutEffect, useCallback } from 'react';
import { View, StyleSheet, FlatList, RefreshControl, TouchableOpacity, ScrollView } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import legendsApi from '../services/LegendsApi';
import { getSelectedSport } from '../utils/selectedSport';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { HeaderAction } from '../components/ScreenHeader';
import EmptyState from '../components/EmptyState';
import { AppImage, AppText, Avatar, Button, Chip, SearchBar, Skeleton } from '../components/ui';
import { radius, space } from '../theme/tokens';
import { openSellerChat, sellerDisplayName } from '../utils/sellerChat';
import { fmtPrice, fmtDate } from '../utils/format';

const firstImage = (images) => (Array.isArray(images) ? images[0] : (typeof images === 'string' ? images : null));

function ProductCard({ item, onPress, onContact }) {
  const DS = useTheme().colors;
  const styles = useThemedStyles(makeStyles);
  // The list sends the seller as an object ({ id, firstName, lastName });
  // older responses had nothing. Rendering the object as text would crash.
  const sellerName = sellerDisplayName(item.seller);
  const posted = item.postedDate || (item.createdAt ? fmtDate(item.createdAt) : '');
  const img = firstImage(item.images);
  return (
    <View style={styles.card}>
      {/* The card opens the listing; Contact sits beside that touchable, not
          inside it — nested, a screen reader heard one element and the button
          couldn't be reached. */}
      <TouchableOpacity onPress={onPress} activeOpacity={0.85} accessibilityRole="button"
        accessibilityLabel={`${item.title}, ${fmtPrice(item.price)}${item.location ? `, ${item.location}` : ''}${sellerName ? `, sold by ${sellerName}` : ''}`}>
        {img
          ? <AppImage uri={img} ratio={4 / 3} fallbackIcon="shopping-outline" />
          : <View style={styles.noImage}><Icon name="shopping-outline" size={28} color={DS.lime} /></View>}
        <View style={styles.body}>
          <AppText variant="footnote" weight="800" numberOfLines={2}>{item.title}</AppText>
          <AppText variant="title3" weight="900" tone="accent" tabular>{fmtPrice(item.price)}</AppText>
          {!!item.location && (
            <View style={styles.inline}>
              <Icon name="map-marker-outline" size={12} color={DS.textMuted} />
              <AppText variant="caption" weight="400" tone="muted" numberOfLines={1} style={{ flex: 1 }}>{item.location}</AppText>
            </View>
          )}
          {!!sellerName && (
            <View style={styles.inline}>
              <Avatar name={sellerName} size={18} />
              <AppText variant="caption" weight="400" tone="muted" numberOfLines={1} style={{ flex: 1 }}>{sellerName}</AppText>
            </View>
          )}
          {!!posted && <AppText variant="micro" weight="400" tone="muted">{posted}</AppText>}
        </View>
      </TouchableOpacity>
      <View style={styles.cardFoot}>
        <Button label="Contact" icon="chat-outline" size="sm" fullWidth onPress={onContact}
          accessibilityLabel={`Contact ${sellerName || 'the seller'} about ${item.title}`} />
      </View>
    </View>
  );
}

export default function MarketPlaceScreen({ navigation }) {
  const DS = useTheme().colors;
  const styles = useThemedStyles(makeStyles);
  const sportName = getSelectedSport().sport?.name || 'sports';
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: true,
      headerBackVisible: true,
      headerTitle: 'Marketplace',
      headerRight: () => <HeaderAction icon="plus" label="Sell" onPress={() => navigation.navigate('CreateProduct')} />,
    });
  }, [navigation]);

  // It showed "No products yet" while loading and when the load failed.
  const loadData = useCallback(async () => {
    const [pRes, cRes] = await Promise.all([
      legendsApi.getMarketplaceProducts(getSelectedSport().sport?.id),
      legendsApi.getMarketplaceCategories(),
    ]);
    setFailed(!pRes.success);   // products already on screen stay
    if (pRes.success) setProducts(pRes.data);
    if (cRes.success) setCategories(cRes.data);
    setLoading(false);
  }, []);
  useEffect(() => { loadData(); }, [loadData]);
  const onRefresh = async () => { setRefreshing(true); await loadData(); setRefreshing(false); };

  const allCategories = [{ id: 'all', name: 'All' }, ...categories];
  const q = searchQuery.trim().toLowerCase();
  const filtered = products.filter((p) => {
    const cat = selectedCategory === 'all' || p.category === selectedCategory;
    const search = !q || (p.title || '').toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q);
    return cat && search;
  });
  const filtering = !!q || selectedCategory !== 'all';

  const empty = loading
    ? <Skeleton.List card rows={3} avatar={0} />
    : failed && !products.length
      ? <EmptyState icon="cloud-off-outline" title="Couldn't load the marketplace" subtitle="Check your connection and try again."
          action={{ label: 'Try again', icon: 'refresh', onPress: () => { setLoading(true); loadData(); } }} />
      : filtering
        ? <EmptyState compact icon="magnify" title="Nothing matches"
            subtitle="Try a different search or category."
            action={{ label: 'Clear filters', onPress: () => { setSearchQuery(''); setSelectedCategory('all'); } }} />
        : <EmptyState icon="shopping-outline" title="Nothing for sale yet"
            subtitle={`Be the first to list ${sportName.toLowerCase()} gear or a service.`}
            action={{ label: 'Sell something', icon: 'plus', onPress: () => navigation.navigate('CreateProduct') }} />;

  return (
    <View style={styles.container}>
      <View style={styles.searchWrap}>
        <SearchBar value={searchQuery} onChangeText={setSearchQuery}
          placeholder={`Search ${sportName.toLowerCase()} gear, services…`} />
      </View>

      {/* flexGrow 0: a horizontal row in a column otherwise takes its share of
          the leftover height, and the chips stretched into half-screen pills. */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }}
        contentContainerStyle={styles.chipList}>
        {allCategories.map((c) => (
          <Chip key={c.id} label={c.name} selected={selectedCategory === c.id} onPress={() => setSelectedCategory(c.id)} />
        ))}
      </ScrollView>

      <FlatList
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        data={loading ? [] : filtered}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}
        keyExtractor={(item) => item.id}
        numColumns={2}
        contentContainerStyle={styles.grid}
        columnWrapperStyle={{ gap: space.sm + 2 }}
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => (
          <ProductCard item={item}
            onPress={() => navigation.navigate('MarketPlacePostDetail', { productId: item.id })}
            onContact={() => openSellerChat(navigation, { sellerId: item.sellerId, seller: item.seller, title: item.title })} />
        )}
        ListEmptyComponent={empty}
      />
    </View>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  searchWrap: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm },
  chipList: { paddingHorizontal: space.lg, paddingBottom: space.sm + 2, gap: space.sm },
  grid: { paddingHorizontal: space.lg, paddingBottom: space['3xl'], gap: space.sm + 2, flexGrow: 1 },
  card: {
    flex: 1, maxWidth: '50%', backgroundColor: DS.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: DS.border,
    overflow: 'hidden',
  },
  noImage: { aspectRatio: 4 / 3, backgroundColor: DS.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  body: { padding: space.sm + 2, gap: space.xs },
  inline: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  cardFoot: { paddingHorizontal: space.sm + 2, paddingBottom: space.sm + 2, marginTop: 'auto' },
});

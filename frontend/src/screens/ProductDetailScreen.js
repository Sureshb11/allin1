import React, { useState, useEffect, useLayoutEffect, useCallback } from 'react';
import { AppImage, AppText, Button, IconButton } from '../components/ui';
import { View, StyleSheet, ScrollView, Share, Dimensions, RefreshControl } from 'react-native';
import { showToast } from '../components/Toast';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space } from '../theme/tokens';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import legendsApi from '../services/LegendsApi';
import EmptyState, { LoadingState } from '../components/EmptyState';
import { fmtPrice, fmtDate } from '../utils/format';
import { openSellerChat, sellerDisplayName } from '../utils/sellerChat';
import { getCurrentUser } from '../utils/currentUser';

const W = Dimensions.get('window').width;

// A listing's images are stored as JSON: an array of URLs, or (older listings) a
// single URL string.
const imagesOf = (p) => (Array.isArray(p?.images) ? p.images.filter(Boolean)
  : (typeof p?.images === 'string' && p.images ? [p.images] : []));

const ProductDetailScreen = ({ route, navigation }) => {
  const DS = useTheme().colors;
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { productId } = route.params || {};
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(null);   // null | 'missing' | 'error'
  const [page, setPage] = useState(0);
  const [contacting, setContacting] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: true, headerBackVisible: true, headerTitle: 'Listing' });
  }, [navigation]);

  const [refreshing, setRefreshing] = useState(false);
  const loadProduct = useCallback(async () => {
    setLoading(true);
    setFailed(null);
    const res = await legendsApi.getMarketplaceProduct(productId);
    if (res.success && res.data) setProduct(res.data);
    // A 404 says "Product not found"; anything else is a failed load worth retrying.
    else setFailed(/not found/i.test(res.error || '') ? 'missing' : 'error');
    setLoading(false);
  }, [productId]);

  useEffect(() => { loadProduct(); }, [loadProduct]);

  // Pull to refresh keeps the listing on screen; a failed pull is a toast.
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    const res = await legendsApi.getMarketplaceProduct(productId);
    if (res.success && res.data) setProduct(res.data);
    else showToast(res.error || "Couldn't refresh this listing.", 'error');
    setRefreshing(false);
  }, [productId]);

  if (loading) return <LoadingState label="Loading listing…" />;

  if (failed || !product) {
    return (
      <View style={[styles.container, styles.centered]}>
        {failed === 'error' ? (
          <EmptyState icon="cloud-off-outline" title="Couldn't load this listing"
            subtitle="Check your connection and try again."
            action={{ label: 'Try again', icon: 'refresh', onPress: loadProduct }} />
        ) : (
          <EmptyState icon="shopping-outline" title="Listing not found"
            subtitle="It may have been sold or removed by the seller."
            action={{ label: 'Back to marketplace', onPress: () => navigation.goBack() }} />
        )}
      </View>
    );
  }

  const images = imagesOf(product);
  const sellerName = sellerDisplayName(product.seller);
  const mine = !!getCurrentUser()?.id && getCurrentUser().id === product.sellerId;

  const contact = async () => {
    if (contacting) return;
    setContacting(true);
    try { await openSellerChat(navigation, { sellerId: product.sellerId, seller: product.seller, title: product.title }); }
    finally { setContacting(false); }
  };

  const share = () => {
    Share.share({
      message: `${product.title} — ${fmtPrice(product.price)}${product.location ? ` · ${product.location}` : ''}\nOn the Local Legends marketplace.`,
    }).catch(() => {});
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={{ paddingBottom: space['5xl'] * 2 + insets.bottom }} showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}>
        {images.length ? (
          <View>
            <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / W))}>
              {images.map((uri, i) => (
                <AppImage key={`${uri}-${i}`} uri={uri} style={styles.image}
                  accessibilityLabel={`Photo ${i + 1} of ${images.length}`} />
              ))}
            </ScrollView>
            {images.length > 1 && (
              <View style={styles.dots} accessible accessibilityLabel={`Photo ${page + 1} of ${images.length}`}>
                {images.map((_, i) => <View key={i} style={[styles.dot, i === page && styles.dotOn]} />)}
              </View>
            )}
          </View>
        ) : (
          <View style={[styles.image, styles.imageEmpty]}>
            <Icon name="shopping-outline" size={56} color={DS.textMuted} />
            <AppText variant="footnote" tone="muted">No photos</AppText>
          </View>
        )}

        <View style={styles.details}>
          {!!product.category && (
            <View style={styles.category}><AppText variant="caption" weight="800" tone="accent" style={{ textTransform: 'capitalize' }}>{product.category}</AppText></View>
          )}
          <AppText variant="title2" accessibilityRole="header">{product.title}</AppText>
          <AppText variant="title1" weight="900" tone="accent" tabular style={{ marginTop: space.xs + 2 }}>{fmtPrice(product.price)}</AppText>

          <View style={styles.metaCard}>
            {!!product.location && (
              <View style={styles.metaRow}>
                <Icon name="map-marker-outline" size={18} color={DS.textMuted} />
                <AppText variant="callout" weight="400" tone="muted">Location</AppText>
                <AppText variant="callout" weight="700" numberOfLines={1} align="right" style={{ flex: 1 }}>{product.location}</AppText>
              </View>
            )}
            {!!sellerName && (
              <View style={styles.metaRow}>
                <Icon name="account-outline" size={18} color={DS.textMuted} />
                <AppText variant="callout" weight="400" tone="muted">Seller</AppText>
                <AppText variant="callout" weight="700" numberOfLines={1} align="right" style={{ flex: 1 }}>{mine ? `${sellerName} (you)` : sellerName}</AppText>
              </View>
            )}
            {!!product.createdAt && (
              <View style={[styles.metaRow, { borderBottomWidth: 0 }]}>
                <Icon name="calendar-blank-outline" size={18} color={DS.textMuted} />
                <AppText variant="callout" weight="400" tone="muted">Listed</AppText>
                <AppText variant="callout" weight="700" align="right" style={{ flex: 1 }}>{fmtDate(product.createdAt, { year: 'auto' })}</AppText>
              </View>
            )}
          </View>

          {!!product.description && (
            <>
              <AppText variant="micro" tone="muted" upper accessibilityRole="header" style={{ marginTop: space.xl, marginBottom: space.xs + 2 }}>Description</AppText>
              <AppText variant="body" tone="secondary">{product.description}</AppText>
            </>
          )}
        </View>
      </ScrollView>

      {/* Pinned; clears the home indicator by the real inset (it was a fixed 30). */}
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>
        <IconButton icon="share-variant-outline" label="Share listing" onPress={share} />
        {mine ? (
          <View style={styles.mineNote}>
            <AppText variant="subhead" weight="700" tone="muted">This is your listing</AppText>
          </View>
        ) : (
          <Button label="Contact seller" icon="chat-outline" size="lg" style={{ flex: 1 }}
            loading={contacting} onPress={contact}
            accessibilityLabel={`Contact ${sellerName || 'the seller'} about ${product.title}`} />
        )}
      </View>
    </View>
  );
};

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  centered: { justifyContent: 'center', alignItems: 'center' },
  image: { width: W, height: W * 0.8, backgroundColor: DS.surfaceLow },
  imageEmpty: { alignItems: 'center', justifyContent: 'center', gap: space.xs + 2 },
  // On a photo, so fixed light dots with a scrim, not theme colours.
  dots: {
    position: 'absolute', bottom: space.md, alignSelf: 'center', flexDirection: 'row', gap: space.xs + 2,
    paddingHorizontal: space.sm, paddingVertical: space.xs, borderRadius: radius.full, backgroundColor: DS.overlay,
  },
  dot: { width: 6, height: 6, borderRadius: radius.full, backgroundColor: DS.white, opacity: 0.45 },
  dotOn: { width: 18, opacity: 1 },
  details: { padding: space.xl },
  category: {
    alignSelf: 'flex-start', backgroundColor: DS.tintAccent, borderRadius: radius.full,
    paddingHorizontal: space.md, paddingVertical: space.xs, marginBottom: space.sm + 2,
  },
  metaCard: { marginTop: space.lg + 2, backgroundColor: DS.surface, borderRadius: radius.lg, paddingHorizontal: space.md + 2 },
  metaRow: {
    flexDirection: 'row', alignItems: 'center', gap: space.sm + 2, minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: DS.border,
  },
  footer: {
    position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: space.sm + 2,
    paddingHorizontal: space.lg, paddingTop: space.md, backgroundColor: DS.bg,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: DS.border,
  },
  mineNote: { flex: 1, height: 52, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: DS.surfaceHigh },
});

export default ProductDetailScreen;

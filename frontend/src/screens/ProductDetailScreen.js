import React, { useState, useEffect, useLayoutEffect, useCallback } from 'react';
import { AppImage } from '../components/ui';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Share, Dimensions } from 'react-native';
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
  const { productId } = route.params || {};
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(null);   // null | 'missing' | 'error'
  const [page, setPage] = useState(0);
  const [contacting, setContacting] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: true, headerBackVisible: true, headerTitle: 'Listing' });
  }, [navigation]);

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
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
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
              <View style={styles.dots}>
                {images.map((_, i) => <View key={i} style={[styles.dot, i === page && styles.dotOn]} />)}
              </View>
            )}
          </View>
        ) : (
          <View style={[styles.image, styles.imageEmpty]}>
            <Icon name="shopping-outline" size={56} color={DS.textMuted} />
            <Text style={styles.imageEmptyText}>No photos</Text>
          </View>
        )}

        <View style={styles.details}>
          {!!product.category && (
            <View style={styles.category}><Text style={styles.categoryText}>{product.category}</Text></View>
          )}
          <Text style={styles.title}>{product.title}</Text>
          <Text style={styles.price}>{fmtPrice(product.price)}</Text>

          <View style={styles.metaCard}>
            {!!product.location && (
              <View style={styles.metaRow}>
                <Icon name="map-marker-outline" size={18} color={DS.textMuted} />
                <Text style={styles.metaLabel}>Location</Text>
                <Text style={styles.metaValue} numberOfLines={1}>{product.location}</Text>
              </View>
            )}
            {!!sellerName && (
              <View style={styles.metaRow}>
                <Icon name="account-outline" size={18} color={DS.textMuted} />
                <Text style={styles.metaLabel}>Seller</Text>
                <Text style={styles.metaValue} numberOfLines={1}>{mine ? `${sellerName} (you)` : sellerName}</Text>
              </View>
            )}
            {!!product.createdAt && (
              <View style={[styles.metaRow, { borderBottomWidth: 0 }]}>
                <Icon name="calendar-blank-outline" size={18} color={DS.textMuted} />
                <Text style={styles.metaLabel}>Listed</Text>
                <Text style={styles.metaValue}>{fmtDate(product.createdAt, { year: 'auto' })}</Text>
              </View>
            )}
          </View>

          {!!product.description && (
            <>
              <Text style={styles.sectionLabel}>Description</Text>
              <Text style={styles.description}>{product.description}</Text>
            </>
          )}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity hitSlop={8} style={styles.shareBtn} onPress={share} accessibilityRole="button" accessibilityLabel="Share listing">
          <Icon name="share-variant-outline" size={20} color={DS.textPrimary} />
        </TouchableOpacity>
        {mine ? (
          <View style={[styles.contactBtn, styles.contactBtnMuted]}>
            <Text style={styles.contactMutedText}>This is your listing</Text>
          </View>
        ) : (
          <TouchableOpacity style={styles.contactBtn} onPress={contact} disabled={contacting}
            accessibilityRole="button" accessibilityLabel={`Contact ${sellerName || 'the seller'}`}>
            {contacting ? <ActivityIndicator color={DS.onLime} /> : (
              <>
                <Icon name="chat-outline" size={18} color={DS.onLime} />
                <Text style={styles.contactText}>Contact seller</Text>
              </>
            )}
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  centered: { justifyContent: 'center', alignItems: 'center' },
  image: { width: W, height: W * 0.8, backgroundColor: DS.surfaceLow },
  imageEmpty: { alignItems: 'center', justifyContent: 'center', gap: 6 },
  imageEmptyText: { fontSize: 13, fontWeight: '600', color: DS.textMuted },
  dots: { position: 'absolute', bottom: 12, alignSelf: 'center', flexDirection: 'row', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.45)' },
  dotOn: { width: 18, backgroundColor: '#fff' },
  details: { padding: 20 },
  category: { alignSelf: 'flex-start', backgroundColor: DS.tintAccent, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, marginBottom: 10 },
  categoryText: { fontSize: 12, fontWeight: '800', letterSpacing: 0.3, color: DS.lime, textTransform: 'capitalize' },
  title: { fontSize: 22, fontWeight: '800', letterSpacing: -0.3, color: DS.textPrimary },
  price: { fontSize: 26, fontWeight: '900', color: DS.lime, marginTop: 6 },
  metaCard: { marginTop: 18, backgroundColor: DS.surface, borderRadius: 16, paddingHorizontal: 14 },
  metaRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: DS.faint,
  },
  metaLabel: { fontSize: 14, color: DS.textMuted },
  metaValue: { flex: 1, textAlign: 'right', fontSize: 14, fontWeight: '700', color: DS.textPrimary },
  sectionLabel: { marginTop: 22, marginBottom: 6, fontSize: 12, fontWeight: '800', letterSpacing: 0.8, color: DS.textMuted, textTransform: 'uppercase' },
  description: { fontSize: 15, lineHeight: 23, color: DS.textVariant },
  footer: {
    position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: 10,
    paddingHorizontal: 16, paddingTop: 12, paddingBottom: 30, backgroundColor: DS.bg,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: DS.faint,
  },
  shareBtn: { width: 52, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: DS.surfaceHigh },
  contactBtn: { flex: 1, height: 52, borderRadius: 14, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: DS.lime },
  contactText: { fontSize: 16, fontWeight: '800', color: DS.onLime },
  contactBtnMuted: { backgroundColor: DS.surfaceHigh },
  contactMutedText: { fontSize: 15, fontWeight: '700', color: DS.textMuted },
});

export default ProductDetailScreen;

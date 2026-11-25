// Create a listing — Marketplace → Sell.
//
// Photos (up to 5), a category, then the listing itself. Errors go under the
// field that needs fixing (they used to be toasts that vanished while you
// scrolled to find the field), and Post waits for a photo still uploading.
import React, { useState, useLayoutEffect } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, StatusBar } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import legendsApi from '../services/LegendsApi';
import { pickAndUploadImage } from '../utils/imageUpload';
import { useFocusOrder } from '../utils/keyboard';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { showToast } from '../components/Toast';
import { getSelectedSport } from '../utils/selectedSport';
import useUnsavedChangesGuard from '../utils/useUnsavedChangesGuard';
import { haptic } from '../utils/haptics';
import { AppImage, AppText, Button, Chip, FormScreen, TextField } from '../components/ui';
import { radius, space } from '../theme/tokens';

const MAX_PHOTOS = 5;
const CATEGORIES = [
  { id: 'equipment', name: 'Equipment' },
  { id: 'services', name: 'Services' },
  { id: 'apparel', name: 'Apparel' },
  { id: 'accessories', name: 'Accessories' },
];

const CreateProductScreen = ({ navigation }) => {
  const DS = useTheme().colors;
  const styles = useThemedStyles(makeStyles);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState('equipment');
  const [location, setLocation] = useState('');
  const [errors, setErrors] = useState({});
  const getFieldProps = useFocusOrder(['title', 'description', 'price', 'location']);
  const [loading, setLoading] = useState(false);
  const [images, setImages] = useState([]);
  const [uploading, setUploading] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: true, headerBackVisible: true, headerTitle: 'Create a listing' });
  }, [navigation]);

  // Back asks before discarding a half-written listing.
  const { markSaved } = useUnsavedChangesGuard({ title, description, price, location, images, category });

  // Typing in a field clears its error.
  const edit = (key, set) => (v) => { set(v); if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined })); };

  const addPhoto = async () => {
    setUploading(true);
    const r = await pickAndUploadImage('marketplace');
    setUploading(false);
    if (r.url) setImages((prev) => [...prev, r.url].slice(0, MAX_PHOTOS));
    else if (r.error) showToast(r.error, 'error', 4000, { title: 'Upload failed' });
  };

  const handleCreate = async () => {
    // Whole rupees only: parseInt let "12abc" through as 12, and "-5" reached the
    // server and came back as a raw validation error.
    const priceNum = String(price).replace(/[,\s₹]/g, '');
    const next = {
      title: title.trim() ? undefined : 'Give the listing a headline',
      description: description.trim() ? undefined : 'Say what it is and what condition it’s in',
      price: /^\d+$/.test(priceNum) ? undefined : 'Enter the price in whole rupees, e.g. 1500',
    };
    setErrors(next);
    if (next.title || next.description || next.price) { haptic.warn(); return; }

    setLoading(true);
    try {
      const res = await legendsApi.createMarketplaceProduct({
        title: title.trim(),
        description: description.trim(),
        price: parseInt(priceNum, 10),
        category,
        // The marketplace is listed per sport; without this every listing was
        // saved as cricket and vanished from the sport it was posted in.
        sport: getSelectedSport().sport?.id || undefined,
        location: location.trim() || undefined,
        images,
      });
      if (res.success) {
        showToast('Your listing is live', 'success');
        markSaved();
        navigation.goBack();
      } else {
        showToast(res.error || 'Couldn’t post the listing', 'error');
      }
    } catch (error) {
      showToast('Something went wrong', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.screen}>
      <StatusBar barStyle={DS.mode === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={DS.bg} />

      {/* FormScreen keeps the focused field above the keyboard and pins Post. */}
      <FormScreen
        footer={
          <Button label={uploading ? 'Uploading photo…' : 'Post listing'} icon="tag-outline" fullWidth
            loading={loading} disabled={uploading} onPress={handleCreate} />
        }>

        <View style={styles.section}>
          <AppText variant="footnote" weight="700" tone="secondary" accessibilityRole="header">
            Photos · {images.length} of {MAX_PHOTOS}
          </AppText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoRow}>
            {images.map((uri, i) => (
              <View key={uri} style={styles.photoWrap}>
                <AppImage uri={uri} radius={radius.md} style={styles.photo} />
                <TouchableOpacity style={styles.photoX} hitSlop={8}
                  accessibilityRole="button" accessibilityLabel={`Remove photo ${i + 1}`}
                  onPress={() => setImages((prev) => prev.filter((_, x) => x !== i))}>
                  <Icon name="close" size={14} color={DS.white} />
                </TouchableOpacity>
              </View>
            ))}
            {images.length < MAX_PHOTOS && (
              <TouchableOpacity style={styles.addPhoto} onPress={addPhoto} disabled={uploading}
                accessibilityRole="button" accessibilityLabel="Add photo" accessibilityState={{ busy: uploading, disabled: uploading }}>
                {uploading
                  ? <ActivityIndicator size="small" color={DS.lime} />
                  : <><Icon name="camera-plus" size={24} color={DS.lime} /><AppText variant="micro" weight="700" tone="accent">Add photo</AppText></>}
              </TouchableOpacity>
            )}
          </ScrollView>
        </View>

        <View style={styles.section}>
          <AppText variant="footnote" weight="700" tone="secondary" accessibilityRole="header">Category</AppText>
          <View style={styles.chips}>
            {CATEGORIES.map((c) => (
              <Chip key={c.id} label={c.name} selected={category === c.id} onPress={() => setCategory(c.id)} />
            ))}
          </View>
        </View>

        <View style={styles.fields}>
          <TextField label="Headline" required value={title} onChangeText={edit('title', setTitle)}
            placeholder="e.g. English willow bat" error={errors.title} maxLength={80}
            {...getFieldProps('title')} />
          <TextField label="Description" required value={description} onChangeText={edit('description', setDescription)}
            placeholder="Condition, size, what’s included" error={errors.description} multiline maxLength={1000}
            {...getFieldProps('description')} />
          <TextField label="Price (₹)" required value={price} onChangeText={edit('price', setPrice)}
            placeholder="e.g. 5000" error={errors.price} keyboardType="number-pad" icon="currency-inr"
            {...getFieldProps('price')} />
          {/* Free text. It was labelled "Venue" with a "Search for a venue…"
              placeholder and a search key, but nothing ever searched. */}
          <TextField label="Location" value={location} onChangeText={setLocation}
            placeholder="e.g. Koramangala, Bengaluru" helper="Where a buyer can collect it"
            {...getFieldProps('location', handleCreate)} />
        </View>
      </FormScreen>
    </View>
  );
};

const makeStyles = (DS) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: DS.bg },
  section: { marginBottom: space.xl, gap: space.md },
  photoRow: { gap: space.md, paddingTop: space.xs + 2, paddingRight: space.lg },
  photoWrap: { position: 'relative' },
  photo: { width: 90, height: 90 },
  photoX: {
    position: 'absolute', top: -6, right: -6, width: 24, height: 24, borderRadius: radius.full,
    backgroundColor: DS.coral, alignItems: 'center', justifyContent: 'center',
  },
  addPhoto: {
    width: 90, height: 90, borderRadius: radius.md, borderWidth: 1.5, borderColor: DS.lime, borderStyle: 'dashed',
    alignItems: 'center', justifyContent: 'center', gap: space.xs,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  fields: { gap: space.lg, marginBottom: space.xl },
});

export default CreateProductScreen;

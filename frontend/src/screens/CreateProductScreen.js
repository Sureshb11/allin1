import { useFocusOrder } from "../utils/keyboard";
import { useTheme, useThemedStyles } from "../theme/ThemeContext";import React, { useState, useLayoutEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, ActivityIndicator, StatusBar, Image } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import legendsApi from '../services/LegendsApi';
import { pickAndUploadImage } from '../utils/imageUpload';












import { showToast } from '../components/Toast';
import { getSelectedSport } from '../utils/selectedSport';
import useUnsavedChangesGuard from '../utils/useUnsavedChangesGuard';
const CreateProductScreen = ({ navigation }) => {const DS = useTheme().colors;const styles = useThemedStyles(makeStyles);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState('equipment');
  const [location, setLocation] = useState('');
  const getFieldProps = useFocusOrder(['title', 'description', 'price', 'location']);
  const [loading, setLoading] = useState(false);
  const [images, setImages] = useState([]);
  const [uploading, setUploading] = useState(false);

  const addPhoto = async () => {
    setUploading(true);
    const r = await pickAndUploadImage('marketplace');
    setUploading(false);
    if (r.url) setImages((prev) => [...prev, r.url].slice(0, 5));   // up to 5 photos
    else if (r.error) showToast(r.error, 'error', 3400, { title: 'Upload failed' });
  };

  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: true,
      headerBackVisible: true,
      headerTitle: 'Create a Listing',
    });
  }, [navigation]);

  const categories = [
  { id: 'equipment', name: 'Equipment' },
  { id: 'services', name: 'Services' },
  { id: 'apparel', name: 'Apparel' },
  { id: 'accessories', name: 'Accessories' }];


  // Back asks before discarding a half-written listing.
  const { markSaved } = useUnsavedChangesGuard({ title, description, price, location, images, category });

  const handleCreate = async () => {
    if (!title.trim()) return showToast('Title is required', 'error');
    if (!description.trim()) return showToast('Description is required', 'error');
    // Whole rupees only: parseInt let "12abc" through as 12, and "-5" reached the
    // server and came back as a raw validation error.
    const priceNum = String(price).replace(/[,\s₹]/g, '');
    if (!/^\d+$/.test(priceNum)) return showToast('Enter the price in whole rupees, e.g. 1500', 'error');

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
        showToast(res.error || 'Failed to create listing', 'error');
      }
    } catch (error) {
      showToast('Something went wrong', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.screen}>
      <StatusBar barStyle={DS.mode === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={DS.surfaceLow} />


      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={styles.container} showsVerticalScrollIndicator={false}>

        {/* Photos */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>PHOTOS</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoRow}>
            {images.map((uri, i) => (
              <View key={i} style={styles.photoThumbWrap}>
                <Image source={{ uri }} style={styles.photoThumb} />
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} style={styles.photoThumbX} onPress={() => setImages((prev) => prev.filter((_, x) => x !== i))}>
                  <Icon name="close" size={14} color="#fff" />
                </TouchableOpacity>
              </View>
            ))}
            {images.length < 5 &&
              <TouchableOpacity style={styles.addPhotoBtn} onPress={addPhoto} disabled={uploading}>
                {uploading ? <ActivityIndicator size="small" color={DS.lime} />
                  : <><Icon name="camera-plus" size={24} color={DS.lime} /><Text style={styles.addPhotoTxt}>Add photo</Text></>}
              </TouchableOpacity>
            }
          </ScrollView>
        </View>

        {/* Category Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>SELECT CATEGORY</Text>
          <View style={styles.categoriesRow}>
            {categories.map((c) =>
            <TouchableOpacity
              key={c.id}
              style={[
              styles.categoryChip,
              category === c.id && styles.categoryChipActive]
              }
              onPress={() => setCategory(c.id)}>
                <Text numberOfLines={1}
                style={[
                styles.categoryChipText,
                category === c.id && styles.categoryChipTextActive]
                }>
                  {c.name}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Form Fields */}
        <View style={styles.formCard}>
          <Text style={styles.label}>Headline</Text>
          <TextInput
            style={styles.input}
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. English Willow Bat"
            placeholderTextColor={DS.textMuted}
            {...getFieldProps('title')} />
          

          <Text style={styles.label}>Description</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            value={description}
            onChangeText={setDescription}
            placeholder="Describe your item..."
            placeholderTextColor={DS.textMuted}
            multiline
            numberOfLines={4}
            {...getFieldProps('description')} />
          

          <Text style={styles.label}>Price (INR)</Text>
          <TextInput
            style={styles.input}
            value={price}
            onChangeText={setPrice}
            placeholder="e.g. 5000"
            placeholderTextColor={DS.textMuted}
            keyboardType="numeric"
            {...getFieldProps('price')} />
          

          <Text style={styles.label}>Venue</Text>
          <TextInput returnKeyType="search" autoCorrect={false} autoCapitalize="none" clearButtonMode="while-editing"
            style={styles.input}
            value={location}
            onChangeText={setLocation}
            placeholder="Search for a venue..."
            placeholderTextColor={DS.textMuted}
            {...getFieldProps('location', handleCreate)} />
          
        </View>

        {/* Submit Button */}
        <TouchableOpacity
          style={[styles.submitButton, loading && styles.submitButtonDisabled]}
          onPress={handleCreate}
          disabled={loading}
          activeOpacity={0.8}>
          {loading ?
          <ActivityIndicator color={DS.bg} /> :

          <Text style={styles.submitButtonText}>POST LISTING</Text>
          }
        </TouchableOpacity>

        <View style={styles.bottomSpacer} />
      </ScrollView>
    </View>);

};

const makeStyles = (DS) => StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: DS.bg
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
    backgroundColor: DS.bg
  },
  headerBackBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: DS.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center'
  },
  headerBackArrow: {
    color: DS.textPrimary,
    fontSize: 18,
    fontWeight: '600'
  },
  headerTitle: {
    color: DS.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 1.2
  },
  headerProfileIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: DS.surfaceHighest,
    alignItems: 'center',
    justifyContent: 'center'
  },
  headerProfileText: {
    color: DS.textVariant,
    fontSize: 14,
    fontWeight: '600'
  },
  container: {
    flex: 1,
    paddingHorizontal: 16
  },
  section: {
    marginTop: 8,
    marginBottom: 20
  },
  sectionTitle: {
    color: DS.textMuted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.4,
    marginBottom: 14
  },
  photoRow: { gap: 10, paddingRight: 16 },
  photoThumbWrap: { position: 'relative' },
  photoThumb: { width: 90, height: 90, borderRadius: 12, backgroundColor: DS.surfaceHigh },
  photoThumbX: { position: 'absolute', top: -6, right: -6, width: 22, height: 22, borderRadius: 11, backgroundColor: DS.coral, alignItems: 'center', justifyContent: 'center' },
  addPhotoBtn: { width: 90, height: 90, borderRadius: 12, borderWidth: 1.5, borderColor: DS.lime, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: 4 },
  addPhotoTxt: { color: DS.lime, fontSize: 11, fontWeight: '700' },
  categoriesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10
  },
  categoryChip: {
    backgroundColor: DS.surfaceHigh,
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 10
  },
  categoryChipActive: {
    backgroundColor: DS.lime
  },
  categoryChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: DS.textMuted
  },
  categoryChipTextActive: {
    color: DS.bg
  },
  formCard: {
    backgroundColor: DS.surfaceHigh,
    borderRadius: 16,
    padding: 18,
    marginBottom: 24
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: DS.textMuted,
    letterSpacing: 0.8,
    marginBottom: 8,
    marginTop: 16,
    textTransform: 'uppercase'
  },
  input: {
    backgroundColor: DS.surfaceLow,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
    color: DS.textPrimary,
    borderWidth: 0
  },
  textArea: {
    height: 110,
    textAlignVertical: 'top',
    paddingTop: 13
  },
  submitButton: {
    backgroundColor: DS.lime,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center'
  },
  submitButtonDisabled: {
    opacity: 0.6
  },
  submitButtonText: {
    color: DS.bg,
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 1.2
  },
  bottomSpacer: {
    height: 40
  }
});

export default CreateProductScreen;
// Upload up to three screenshots of past stats; they go to an admin to check.
import React, { useState } from 'react';
import { View, StyleSheet, TouchableOpacity, Image, ScrollView } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { launchImageLibrary } from 'react-native-image-picker';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { haptic } from '../utils/haptics';
import { showToast } from '../components/Toast';
import legendsApi from '../services/LegendsApi';
import { AppText, Button, Tabs } from '../components/ui';
import { radius, space } from '../theme/tokens';
import StepLayout from './historicalStats/StepLayout';

const BALL_TYPES = [
  { key: 'overall', label: 'Overall' }, { key: 'leather', label: 'Leather' },
  { key: 'tennis', label: 'Tennis' }, { key: 'indoor', label: 'Box' },
];

export default function HistoricalStatsUploadScreen({ navigation, route }) {
  const { colors: DS } = useTheme();
  const s = useThemedStyles(makeStyles);
  const sport = route.params?.sport;
  
  const [imageUris, setImageUris] = useState([]);
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [ballType, setBallType] = useState('overall'); // 'overall', 'leather', 'tennis'

  const pickImage = async () => {
    haptic.tick();
    const result = await launchImageLibrary({ 
      mediaType: 'photo', 
      quality: 0.8,
      includeBase64: true,
      selectionLimit: 3 - imageUris.length, // Allow up to 3 total
    });
    
    if (result.assets && result.assets.length > 0) {
      const newImages = result.assets.map(a => ({
        uri: a.uri,
        base64: a.base64,
        type: a.type || 'image/jpeg'
      }));
      setImageUris(prev => [...prev, ...newImages].slice(0, 3));
    }
  };

  const removeImage = (indexToRemove) => {
    haptic.tick();
    setImageUris(prev => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const handleExtract = async () => {
    if (imageUris.length === 0 || !confirmed) return;
    haptic.impact();
    
    setSubmitting(true);
    try {
      const profileRes = await legendsApi.getUserProfile(sport?.id);
      if (!profileRes.success || !profileRes.player?.id) {
        showToast('Couldn’t find your player profile.', 'error');
        setSubmitting(false);
        return;
      }

      const res = await legendsApi.submitHistoricalStats(profileRes.player.id, {
        data: {}, // No data sent from user anymore
        imageUrls: imageUris, // Contains objects with base64 and type
        ballType // Include ballType in payload
      });
      
      if (res.success) {
        navigation.navigate('HistoricalStatsSuccess', { sport });
      } else {
        showToast(res.error || 'Failed to submit stats.', 'error');
      }
    } catch (e) {
      showToast('The upload didn’t go through. Please try again.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const ready = imageUris.length > 0 && confirmed;
  return (
    <StepLayout step={1} title="Upload scorecards"
      subtitle="Up to 3 screenshots of your batting, bowling or fielding stats. An admin checks them before they show on your profile."
      footer={
        <>
          {/* Why Submit is disabled, instead of a button that just greys out. */}
          {!ready && !submitting && (
            <AppText variant="caption" tone="muted" align="center" style={{ marginBottom: space.sm }}>
              {imageUris.length === 0 ? 'Add at least one screenshot.' : 'Tick the confirmation above to submit.'}
            </AppText>
          )}
          <Button label={submitting ? 'Uploading…' : 'Submit for review'} icon="cloud-upload-outline" size="lg" fullWidth
            loading={submitting} disabled={!ready} onPress={handleExtract} />
        </>
      }>
      {imageUris.length === 0 ? (
        <TouchableOpacity style={s.dropzone} activeOpacity={0.8} onPress={pickImage}
          accessibilityRole="button" accessibilityLabel="Select screenshots, up to 3">
          <Icon name="image-multiple-outline" size={40} color={DS.lime} />
          <AppText variant="subhead" weight="800" style={{ marginTop: space.lg }}>Tap to select screenshots</AppText>
          <AppText variant="footnote" tone="muted" style={{ marginTop: space.xs + 2 }}>Up to 3 images (JPG or PNG)</AppText>
        </TouchableOpacity>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.previewScroll}>
          {imageUris.map((img, index) => (
            <View key={img.uri || index} style={s.previewWrapper}>
              <Image source={{ uri: img.uri }} style={s.previewImage} resizeMode="cover"
                accessible accessibilityLabel={`Screenshot ${index + 1}`} />
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove screenshot ${index + 1}`} hitSlop={8}
                style={s.removeBtn} onPress={() => removeImage(index)}>
                <Icon name="close" size={16} color={DS.white} />
              </TouchableOpacity>
            </View>
          ))}
          {imageUris.length < 3 && (
            <TouchableOpacity style={s.addMoreBtn} onPress={pickImage} activeOpacity={0.8}
              accessibilityRole="button" accessibilityLabel="Add another screenshot">
              <Icon name="plus" size={32} color={DS.lime} />
              <AppText variant="callout" weight="800" tone="accent" style={{ marginTop: space.sm }}>Add</AppText>
            </TouchableOpacity>
          )}
        </ScrollView>
      )}

      {imageUris.length > 0 && (
        <View style={{ marginTop: space.xl, gap: space.md }}>
          <AppText variant="micro" tone="muted" upper accessibilityRole="header">These stats are for</AppText>
          <Tabs variant="segmented" items={BALL_TYPES} value={ballType} onChange={setBallType} />
          <TouchableOpacity style={s.confirmBox} activeOpacity={0.9}
            onPress={() => { haptic.tick(); setConfirmed(!confirmed); }}
            accessibilityRole="checkbox" accessibilityState={{ checked: confirmed }}
            accessibilityLabel="I confirm these are my stats and I have the right to upload them">
            <View style={[s.checkbox, confirmed && s.checkboxActive]}>
              {confirmed && <Icon name="check" size={16} color={DS.onLime} />}
            </View>
            <AppText variant="callout" weight="400" tone="secondary" style={{ flex: 1 }}>
              I confirm these are my stats and I have the right to upload them.
            </AppText>
          </TouchableOpacity>
        </View>
      )}
    </StepLayout>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  dropzone: {
    height: 220, borderRadius: radius.xxl, borderWidth: 2, borderColor: DS.border, borderStyle: 'dashed',
    backgroundColor: DS.surface, alignItems: 'center', justifyContent: 'center', padding: space.xl,
  },
  previewScroll: { gap: space.lg, paddingRight: space.xl },
  previewWrapper: { width: 180, height: 240, borderRadius: radius.xl, overflow: 'hidden', borderWidth: 2, borderColor: DS.lime },
  previewImage: { width: '100%', height: '100%' },
  removeBtn: {
    position: 'absolute', top: space.md, right: space.md, width: 32, height: 32, borderRadius: radius.full,
    backgroundColor: DS.overlay, alignItems: 'center', justifyContent: 'center',
  },
  addMoreBtn: {
    width: 120, height: 240, borderRadius: radius.xl, borderWidth: 2, borderColor: DS.border, borderStyle: 'dashed',
    backgroundColor: DS.surface, alignItems: 'center', justifyContent: 'center',
  },
  checkbox: {
    width: 24, height: 24, borderRadius: radius.xs + 2, borderWidth: 2, borderColor: DS.border,
    alignItems: 'center', justifyContent: 'center', backgroundColor: DS.surface,
  },
  checkboxActive: { backgroundColor: DS.lime, borderColor: DS.lime },
  confirmBox: {
    flexDirection: 'row', alignItems: 'center', gap: space.lg, backgroundColor: DS.surface, padding: space.lg,
    borderRadius: radius.lg, borderWidth: 1, borderColor: DS.border,
  },
});

import { useFocusOrder } from "../utils/keyboard";
import { useTheme, useThemedStyles } from "../theme/ThemeContext";
import React, { useState, useEffect, useLayoutEffect } from 'react';
import { View, StyleSheet, Pressable, ActivityIndicator } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import PlayerRoleFields from '../components/PlayerRoleFields';
import { validatePlayerProfile } from '../sports/cricketProfile';
import legendsApi from '../services/LegendsApi';
import { pickAndUploadImage } from '../utils/imageUpload';
import { setCurrentAvatar, loadCurrentUser } from '../utils/currentUser';
import { getSelectedSport } from '../utils/selectedSport';
import { getFind } from '../sports/find';

import { showToast } from '../components/Toast';
import useUnsavedChangesGuard from '../utils/useUnsavedChangesGuard';
import { AppText, Avatar, Button, Card, Chip, FormScreen, ListRow, Skeleton, TextField } from '../components/ui';
import EmptyState from '../components/EmptyState';
import { space, radius as radiusScale } from '../theme/tokens';
import haptic from '../utils/haptics';
const EditPlayerProfileScreen = ({ navigation }) => {
  const DS = useTheme().colors;
  const styles = useThemedStyles(makeStyles);
  
  const sportId = getSelectedSport().sport?.id || 'cricket';
  const sportRoles = getFind(sportId).roles || [];

  const fieldOrder = [
    'name', 'email', 'phone', 'dateOfBirth', 'height', 'weight',
    'city', 'district', 'state', 'country', 'pincode', 'bio'
  ];
  const getFieldProps = useFocusOrder(fieldOrder);

  const [profile, setProfile] = useState({
    name: '', email: '', phone: '', city: '', district: '', state: '', country: '', pincode: '',
    primaryRole: null, battingStyle: null, bowlingStyle: null, dateOfBirth: '', height: '', weight: '', bio: '',
  });
  const [saving, setSaving] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [loadState, setLoadState] = useState('loading'); // loading | failed | ready
  const profileLoaded = loadState === 'ready';
  const scrollRef = React.useRef(null);
  const playY = React.useRef(0);
  const [citySuggest, setCitySuggest] = useState([]);
  const cityTimer = React.useRef(null);

  const onCityChange = (text) => {
    setProfile((prev) => ({ ...prev, city: text }));
    if (cityTimer.current) clearTimeout(cityTimer.current);
    if (text.trim().length < 2) { setCitySuggest([]); return; }
    cityTimer.current = setTimeout(async () => {
      const res = await legendsApi.searchPincodes(text.trim());
      setCitySuggest(res.data || []);
    }, 250);
  };

  const pickCity = (s) => {
    setProfile((prev) => ({ ...prev, city: s.city, district: s.district, state: s.state, country: s.country || 'India', pincode: s.pincode }));
    setCitySuggest([]);
  };

  const changeAvatar = async () => {
    setUploadingAvatar(true);
    const r = await pickAndUploadImage('avatars');
    setUploadingAvatar(false);
    if (r.url) {
      setAvatarUrl(r.url);
      setCurrentAvatar(r.url);
      const saved = await legendsApi.updateUserProfile({ avatarUrl: r.url });
      if (!saved.success) showToast(saved.error || 'Please try again', 'error', 3400, { title: 'Could not save photo' });
    } else if (r.error) {
      showToast(r.error, 'error', 3400, { title: 'Upload failed' });
    }
  };

  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: true,
      headerBackVisible: true,
      headerTitle: 'Edit profile',
    });
  }, [navigation]);

  const load = React.useCallback(() => {
    setLoadState('loading');
    legendsApi.getUserProfile().then((res) => {
      if (!res?.success) { setLoadState('failed'); return; }
      const u = res.data || {};
      const p = res?.player || null;
      const name = u.name || `${u.firstName || ''} ${u.lastName || ''}`.trim();
      setProfile((prev) => ({
        ...prev, name, phone: u.phone || '', email: u.email || '', bio: u.bio || '',
        city: u.city || '', district: u.district || '', state: u.state || '', country: u.country || '', pincode: u.pincode || '',
        dateOfBirth: u.dateOfBirth || '', height: u.height || '', weight: u.weight || '',
        primaryRole: p?.role && p.role !== 'Player' ? p.role : null,
        battingStyle: p?.battingStyle || null,
        bowlingStyle: p?.bowlingStyle || null,
      }));
      if (u.avatarUrl) setAvatarUrl(u.avatarUrl);
      setLoadState('ready');
    }).catch(() => setLoadState('failed'));
  }, []);
  useEffect(() => { load(); }, [load]);

  const [errors, setErrors] = useState({});

  // Back asks before discarding edits; the baseline is taken once the profile has loaded.
  const { markSaved } = useUnsavedChangesGuard(profile, { ready: profileLoaded });  // avatar uploads save instantly

  const handleSave = async () => {
    // Every sport needs a name; how-you-play is checked for cricket only.
    // Errors show under their fields; scroll to the first one.
    const problems = sportId === 'cricket' ? validatePlayerProfile(profile)
      : (String(profile.name || '').trim() ? {} : { name: 'A player needs a name' });
    setErrors(problems);
    if (Object.keys(problems).length) {
      haptic.warn();
      scrollRef.current?.scrollTo?.({ y: problems.name ? 0 : Math.max(0, playY.current - space.lg), animated: true });
      return;
    }
    
    setSaving(true);
    const parts = (profile.name || '').trim().split(/\s+/);
    const firstName = parts.shift() || 'Player';
    const lastName = parts.join(' ') || '-';
    const res = await legendsApi.updateUserProfile({
      firstName, lastName, bio: profile.bio || null,
      city: profile.city || null, district: profile.district || null,
      state: profile.state || null, country: profile.country || null, pincode: profile.pincode || null,
      dateOfBirth: profile.dateOfBirth || null, height: profile.height || null, weight: profile.weight || null,
      phone: profile.phone || null, email: profile.email || null,
    });
    
    let playerSaved = true;
    if (res.success) {
      const saved = await legendsApi.saveMyPlayer({
        sport: sportId,
        role: profile.primaryRole,
        battingStyle: sportId === 'cricket' ? profile.battingStyle : null,
        bowlingStyle: sportId === 'cricket' ? profile.bowlingStyle : null,
      });
      playerSaved = saved.success;
      if (!saved.success) showToast(saved.error || 'Could not save how you play.', 'info', 3400, { title: 'Saved, mostly' });
    }
    setSaving(false);
    if (res.success) {
      if (playerSaved) showToast('Profile updated.', 'success');
      markSaved();
      // Refresh the cached identity: Rankings reads your city/state from it to
      // offer "your city" and "your state" boards.
      loadCurrentUser(true);
      navigation.goBack();
    } else {
      showToast(res.error || 'Could not update profile.', 'error');
    }
  };

  const set = (key) => (text) => {
    setProfile((prev) => ({ ...prev, [key]: text }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  // Until the profile has loaded there is nothing to edit — and a blank form
  // saved after a failed load would overwrite the real profile with nulls.
  if (loadState !== 'ready') {
    return (
      <View style={styles.container}>
        {loadState === 'loading'
          ? <View style={styles.form}><Skeleton circle size={72} /><View style={{ height: space.xl }} /><Skeleton.List rows={6} avatar={0} /></View>
          : <EmptyState icon="cloud-off-outline" title="Couldn't load your profile"
              subtitle="Check your connection. Nothing has been changed."
              action={{ label: 'Try again', onPress: load }} />}
      </View>
    );
  }

  return (
    // FormScreen keeps the focused field above the keyboard and pins Save.
    <FormScreen scrollRef={scrollRef} contentContainerStyle={{ padding: 0 }}
      footer={<Button label="Save profile" fullWidth loading={saving} onPress={handleSave} />}>

      <View style={styles.form}>
        {/* ── Photo ── */}
        <View style={styles.photoRow}>
          <Pressable onPress={changeAvatar} disabled={uploadingAvatar} hitSlop={8}
            accessibilityRole="button" accessibilityLabel="Change profile photo"
            accessibilityState={{ busy: uploadingAvatar }}>
            <Avatar name={profile.name || '?'} uri={avatarUrl} size={72} ring />
            <View style={styles.avatarBadge}>
              {uploadingAvatar ? <ActivityIndicator size="small" color={DS.onLime} /> : <Icon name="camera" size={14} color={DS.onLime} />}
            </View>
          </Pressable>
          <AppText variant="footnote" tone="muted" style={{ flex: 1 }}>
            Tap the photo to change it. A new photo saves straight away.
          </AppText>
        </View>

        {/* ── About you ── */}
        <Section title="About you" />
        <TextField label="Full name" required value={profile.name} onChangeText={set('name')} error={errors.name}
          autoCapitalize="words" textContentType="name" autoComplete="name" style={styles.field} {...getFieldProps('name')} />
        <TextField label="Email" value={profile.email} onChangeText={set('email')} keyboardType="email-address"
          autoCapitalize="none" autoCorrect={false} textContentType="emailAddress" autoComplete="email"
          style={styles.field} {...getFieldProps('email')} />
        <TextField label="Phone" value={profile.phone} onChangeText={set('phone')} keyboardType="phone-pad"
          textContentType="telephoneNumber" autoComplete="tel" style={styles.field} {...getFieldProps('phone')} />
        <TextField label="Date of birth" value={profile.dateOfBirth} onChangeText={set('dateOfBirth')}
          textContentType="birthdate" style={styles.field} {...getFieldProps('dateOfBirth')} />
        <View style={styles.row}>
          <TextField label="Height" value={profile.height} onChangeText={set('height')} style={[styles.field, styles.half]} {...getFieldProps('height')} />
          <TextField label="Weight" value={profile.weight} onChangeText={set('weight')} style={[styles.field, styles.half]} {...getFieldProps('weight')} />
        </View>

        {/* ── How you play ── */}
        <View onLayout={(e) => { playY.current = e.nativeEvent.layout.y; }}>
          <Section title="How you play" />
          {sportId === 'cricket' ? (
            <View style={styles.field}>
              <PlayerRoleFields value={profile} onChange={(v) => { setProfile((prev) => ({ ...prev, ...v })); setErrors((e) => ({ ...e, primaryRole: undefined, battingStyle: undefined })); }} errors={errors} />
            </View>
          ) : (
            <View style={[styles.field, styles.chips]} accessibilityRole="radiogroup" accessibilityLabel="Primary role">
              {sportRoles.map((r) => (
                <Chip key={r} label={r} selected={profile.primaryRole === r}
                  onPress={() => setProfile((prev) => ({ ...prev, primaryRole: r }))} />
              ))}
            </View>
          )}
        </View>

        {/* ── Where you play ── */}
        <Section title="Where you play" hint="Rankings use this for your city and state boards." />
        <View style={[styles.field, { zIndex: 10 }]}>
          <TextField label="City or town" value={profile.city} onChangeText={onCityChange}
            placeholder="Start typing your city or town…" autoCorrect={false} textContentType="addressCity"
            {...getFieldProps('city')} />
          {citySuggest.length > 0 && (
            <Card padding="none" style={{ marginTop: space.sm }}>
              {citySuggest.map((c, i) => (
                <ListRow key={`${c.pincode}-${i}`} icon="map-marker-outline" title={c.city}
                  subtitle={`${c.district}, ${c.state} · ${c.pincode}`} divider={i < citySuggest.length - 1}
                  onPress={() => pickCity(c)} />
              ))}
            </Card>
          )}
        </View>
        <View style={styles.row}>
          <TextField label="District" value={profile.district} onChangeText={set('district')} style={[styles.field, styles.half]} {...getFieldProps('district')} />
          <TextField label="State" value={profile.state} onChangeText={set('state')} style={[styles.field, styles.half]} {...getFieldProps('state')} />
        </View>
        <View style={styles.row}>
          <TextField label="Country" value={profile.country} onChangeText={set('country')} style={[styles.field, styles.half]} {...getFieldProps('country')} />
          <TextField label="Pincode" value={profile.pincode} onChangeText={set('pincode')} keyboardType="number-pad"
            textContentType="postalCode" style={[styles.field, styles.half]} {...getFieldProps('pincode')} />
        </View>

        {/* ── Bio ── */}
        <Section title="Bio" />
        <TextField label="What other players see" value={profile.bio} onChangeText={set('bio')} multiline
          placeholder="A line or two about your game" style={styles.field}
          {...getFieldProps('bio', handleSave)} />
      </View>
    </FormScreen>
  );
};

function Section({ title, hint }) {
  return (
    <View style={{ marginTop: space.lg, marginBottom: space.md }}>
      <AppText variant="caption" weight="800" tone="muted" upper accessibilityRole="header">{title}</AppText>
      {!!hint && <AppText variant="footnote" tone="muted" style={{ marginTop: space.xxs }}>{hint}</AppText>}
    </View>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  form: { padding: space.lg },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  avatarBadge: {
    position: 'absolute', right: -4, bottom: -4, width: 26, height: 26, borderRadius: radiusScale.full, backgroundColor: DS.lime,
    alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: DS.bg,
  },
  row: { flexDirection: 'row', gap: space.md },
  half: { flex: 1 },
  field: { marginBottom: space.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});

export default EditPlayerProfileScreen;

// Create or edit a club (docs/CLUBS.md).
//
//   navigate('ClubProfile', { sport })    new club — from the Create sheet's "Club"
//   navigate('ClubProfile', { clubId })   edit — from the club page's Edit (admins)
//
// A new club opens on its own page once saved; you are its owner. The owner
// can also delete it here.
import React, { useState, useEffect, useLayoutEffect } from 'react';
import { View, Alert } from 'react-native';
import { AppText, Button, FormScreen, Skeleton, TextField } from '../components/ui';
import EmptyState from '../components/EmptyState';
import { space } from '../theme/tokens';
import legendsApi from '../services/LegendsApi';
import { showToast } from '../components/Toast';
import { haptic } from '../utils/haptics';
import { useFocusOrder } from '../utils/keyboard';
import useUnsavedChangesGuard from '../utils/useUnsavedChangesGuard';
import { getSelectedSport } from '../utils/selectedSport';

// Grouped as the club page shows them. `key` is the API field.
const SECTIONS = [
  { title: 'The club', fields: [
    { key: 'name', label: 'Club name', required: true, placeholder: 'e.g. Mylapore Cricket Club', autoCapitalize: 'words', maxLength: 80 },
    { key: 'foundedYear', label: 'Founded', placeholder: 'Year, e.g. 1998', keyboard: 'number-pad', maxLength: 4 },
    { key: 'bio', label: 'About', placeholder: 'Who you are, where you play, who can join', multiline: true, maxLength: 1000 },
  ] },
  { title: 'People', fields: [
    { key: 'president', label: 'President', autoCapitalize: 'words', maxLength: 80 },
    { key: 'secretary', label: 'Secretary', autoCapitalize: 'words', maxLength: 80 },
  ] },
  { title: 'Where', fields: [
    { key: 'address', label: 'Address', placeholder: 'Ground or clubhouse', maxLength: 200 },
    { key: 'city', label: 'City', autoCapitalize: 'words', maxLength: 80 },
    { key: 'state', label: 'State', autoCapitalize: 'words', maxLength: 80 },
    { key: 'country', label: 'Country', autoCapitalize: 'words', maxLength: 80 },
  ] },
  { title: 'Contact', fields: [
    { key: 'phone', label: 'Phone', keyboard: 'phone-pad', maxLength: 30 },
    { key: 'email', label: 'Email', keyboard: 'email-address', autoCapitalize: 'none', maxLength: 120 },
    { key: 'website', label: 'Website', keyboard: 'url', autoCapitalize: 'none', placeholder: 'myclub.in', maxLength: 200 },
  ] },
  { title: 'Membership', fields: [
    { key: 'membershipFee', label: 'Membership fee', placeholder: 'e.g. ₹2,000 a year', maxLength: 60 },
    { key: 'facilities', label: 'Facilities', placeholder: 'Nets, floodlights, changing rooms',
      helper: 'Separate with commas', multiline: true },
  ] },
];
const FIELDS = SECTIONS.flatMap((s) => s.fields);
const FIELD_KEYS = FIELDS.map((f) => f.key);
const EMPTY = Object.fromEntries(FIELD_KEYS.map((k) => [k, '']));

// The checks the server makes (lib/clubAccess.js), so the message lands under
// the field before a round trip.
export function validateClub(p, year = new Date().getFullYear()) {
  const e = {};
  if (p.name.trim().length < 2) e.name = 'Give the club a name';
  if (p.foundedYear && !(/^\d{4}$/.test(p.foundedYear) && +p.foundedYear >= 1800 && +p.foundedYear <= year)) {
    e.foundedYear = `A year between 1800 and ${year}`;
  }
  if (p.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email.trim())) e.email = 'That email doesn’t look right';
  if (p.phone.trim() && !/^[+\d][\d\s()-]{5,}$/.test(p.phone.trim())) e.phone = 'That phone number doesn’t look right';
  if (p.website.trim() && !/^(https?:\/\/)?[^\s/]+\.[^\s]+$/i.test(p.website.trim())) e.website = 'That doesn’t look like a link';
  return e;
}

// Form state → API body. Cleared fields go as '' so the server clears them.
export function clubBody(p) {
  const body = {};
  for (const k of FIELD_KEYS) {
    if (k === 'foundedYear') body.foundedYear = p.foundedYear ? parseInt(p.foundedYear, 10) : null;
    else if (k === 'facilities') body.facilities = p.facilities.split(',').map((s) => s.trim()).filter(Boolean);
    else body[k] = p[k].trim();
  }
  return body;
}

const ClubProfileScreen = ({ navigation, route }) => {
  const { clubId, sport: sportParam } = route.params || {};
  const editing = !!clubId;
  const [loading, setLoading] = useState(editing);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [canDelete, setCanDelete] = useState(false);
  const [errors, setErrors] = useState({});
  const [profile, setProfile] = useState(EMPTY);
  const field = useFocusOrder(FIELD_KEYS);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: true,
      headerTitle: editing ? 'Edit club' : 'New club',
      headerSubtitle: editing ? undefined : 'You’ll run it — add teams and members after',
    });
  }, [navigation, editing]);

  const loadClub = async () => {
    setLoading(true);
    setLoadError(false);
    const res = await legendsApi.getClub(clubId);
    if (res.success && res.data) {
      const c = res.data;
      const next = { ...EMPTY };
      for (const k of FIELD_KEYS) next[k] = c[k] == null ? '' : String(c[k]);
      next.facilities = Array.isArray(c.facilities) ? c.facilities.join(', ') : '';
      setProfile(next);
      setCanDelete(!!c.viewer?.canDelete);
    } else {
      setLoadError(true);
    }
    setLoading(false);
  };

  useEffect(() => { if (editing) loadClub(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Back asks before discarding edits (baseline re-taken once the club has loaded).
  const { markSaved } = useUnsavedChangesGuard(profile, { ready: !loading });

  const set = (k) => (text) => {
    setProfile((p) => ({ ...p, [k]: text }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const handleSave = async () => {
    const found = validateClub(profile);
    setErrors(found);
    if (Object.keys(found).length) { haptic.warn(); return; }
    setSaving(true);
    const body = clubBody(profile);
    const res = editing
      ? await legendsApi.updateClub(clubId, body)
      : await legendsApi.createClub({ ...body, sport: sportParam || getSelectedSport().sport?.id || undefined });
    setSaving(false);
    if (!res.success) { showToast(res.error || 'Couldn’t save the club', 'error'); return; }
    markSaved();
    if (editing) {
      showToast('Club updated', 'success');
      navigation.goBack();
    } else {
      showToast(`${res.data.name} is live — you run it`, 'success');
      navigation.replace('ClubDetail', { clubId: res.data.id, name: res.data.name });
    }
  };

  const confirmDelete = () => {
    Alert.alert('Delete this club?', 'Its members are removed and its teams are unlinked. This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete club', style: 'destructive', onPress: async () => {
        setDeleting(true);
        const res = await legendsApi.deleteClub(clubId);
        setDeleting(false);
        if (!res.success) { showToast(res.error || 'Couldn’t delete the club', 'error'); return; }
        markSaved();
        showToast('Club deleted', 'success');
        navigation.navigate('Clubs', undefined, { pop: true });
      } },
    ]);
  };

  if (loading) return <View style={{ flex: 1 }}><Skeleton.List rows={6} avatar={0} /></View>;
  if (loadError) {
    return (
      <EmptyState icon="cloud-off-outline" title="Couldn't load the club" subtitle="Check your connection and try again."
        action={{ label: 'Try again', icon: 'refresh', onPress: loadClub }} />
    );
  }

  const lastKey = FIELD_KEYS[FIELD_KEYS.length - 1];
  return (
    <FormScreen footer={<Button label={editing ? 'Save changes' : 'Create club'} fullWidth loading={saving} onPress={handleSave} />}>
      <View style={{ gap: space.xxl }}>
        {SECTIONS.map((s) => (
          <View key={s.title} style={{ gap: space.lg }}>
            <AppText variant="footnote" weight="800" tone="muted" upper>{s.title}</AppText>
            {s.fields.map((f) => {
              const focus = f.key === lastKey ? field(f.key, handleSave) : field(f.key);
              return (
                <TextField key={f.key} label={f.label} required={f.required} placeholder={f.placeholder}
                  helper={f.helper} value={profile[f.key]} onChangeText={set(f.key)} error={errors[f.key]}
                  keyboardType={f.keyboard || 'default'} autoCapitalize={f.autoCapitalize}
                  autoCorrect={f.keyboard ? false : undefined} maxLength={f.maxLength}
                  {...(f.multiline ? { multiline: true, ref: focus.ref } : focus)} />
              );
            })}
          </View>
        ))}
        {editing && canDelete && (
          <Button label="Delete club" variant="secondary" tone="danger" fullWidth loading={deleting} onPress={confirmDelete} />
        )}
      </View>
    </FormScreen>
  );
};

export default ClubProfileScreen;

import { useFocusOrder } from '../utils/keyboard';
import React, { useState, useEffect, useLayoutEffect } from 'react';
import { View } from 'react-native';
import { Button, FormScreen, Skeleton, TextField } from '../components/ui';
import { space } from '../theme/tokens';
import legendsApi from '../services/LegendsApi';














import { showToast } from '../components/Toast';
import useUnsavedChangesGuard from '../utils/useUnsavedChangesGuard';
const FIELDS = [
  { key: 'clubName', label: 'Club Name', required: true }, { key: 'president', label: 'President' }, { key: 'secretary', label: 'Secretary' },
  { key: 'foundedYear', label: 'Founded Year', keyboard: 'numeric' }, { key: 'address', label: 'Address' },
  { key: 'city', label: 'City' }, { key: 'state', label: 'State' }, { key: 'country', label: 'Country' },
  { key: 'phone', label: 'Phone', keyboard: 'phone-pad' }, { key: 'email', label: 'Email', keyboard: 'email-address' },
  { key: 'website', label: 'Website' }, { key: 'membershipFee', label: 'Membership Fee' },
  { key: 'facilities', label: 'Facilities (comma separated)', multiline: true }, { key: 'bio', label: 'Bio', multiline: true }
];
const FIELD_KEYS = FIELDS.map(f => f.key);

const ClubProfileScreen = ({ navigation, route }) => {
  const { clubId } = route.params || {};
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  // Shown under the field it's about, not as a toast that's gone before you find the field.
  const [errors, setErrors] = useState({});
  const getFieldProps = useFocusOrder(FIELD_KEYS);
  const [profile, setProfile] = useState({
    clubName: '', president: '', secretary: '', foundedYear: '', address: '',
    city: '', state: '', country: '', phone: '', email: '', website: '',
    membershipFee: '', facilities: '', bio: ''
  });

  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: true,
      headerBackVisible: true,
      headerTitle: 'Club Profile',
    });
  }, [navigation]);

  useEffect(() => {if (clubId) loadClub();}, []);

  const loadClub = async () => {
    setLoading(true);
    try {
      const res = await legendsApi.getClub(clubId);
      if (res.success && res.data) {
        const c = res.data;
        setProfile({
          clubName: c.name || '', president: c.president || '', secretary: c.secretary || '',
          foundedYear: c.foundedYear ? String(c.foundedYear) : '',
          address: c.address || '', city: c.city || '', state: c.state || '', country: c.country || '',
          phone: c.phone || '', email: c.email || '', website: c.website || '',
          membershipFee: c.membershipFee || '',
          facilities: Array.isArray(c.facilities) ? c.facilities.join(', ') : c.facilities || '',
          bio: c.bio || ''
        });
      }
    } catch (e) {} finally {setLoading(false);}
  };

  // Back asks before discarding edits (baseline re-taken once the club has loaded).
  const { markSaved } = useUnsavedChangesGuard(profile, { ready: !loading });

  const handleSave = async () => {
    if (!profile.clubName.trim()) { setErrors({ clubName: 'Give the club a name' }); return; }
    setErrors({});
    setSaving(true);
    try {
      const data = {
        name: profile.clubName.trim(),
        president: profile.president.trim() || undefined,
        secretary: profile.secretary.trim() || undefined,
        foundedYear: profile.foundedYear ? parseInt(profile.foundedYear, 10) : undefined,
        address: profile.address.trim() || undefined,
        city: profile.city.trim() || undefined, state: profile.state.trim() || undefined,
        country: profile.country.trim() || undefined, phone: profile.phone.trim() || undefined,
        email: profile.email.trim() || undefined, website: profile.website.trim() || undefined,
        membershipFee: profile.membershipFee.trim() || undefined,
        facilities: profile.facilities ? profile.facilities.split(',').map((s) => s.trim()).filter(Boolean) : undefined,
        bio: profile.bio.trim() || undefined
      };
      const res = clubId ? await legendsApi.updateClub(clubId, data) : await legendsApi.createClub(data);
      if (res.success) {showToast('Club profile saved!', 'success');markSaved();navigation.goBack();} else
      showToast(res.error || 'Failed to save', 'error');
    } catch (e) {showToast('Something went wrong', 'error');} finally {setSaving(false);}
  };

  if (loading) return <View style={{ flex: 1 }}><Skeleton.List rows={6} avatar={0} /></View>;

  return (
    <FormScreen footer={<Button label="Save club profile" fullWidth loading={saving} onPress={handleSave} />}>
      <View style={{ gap: space.lg }}>
        {FIELDS.map((f) =>
          <TextField key={f.key} label={f.label} required={f.required} value={profile[f.key]}
            error={errors[f.key]}
            onChangeText={(text) => { setProfile({ ...profile, [f.key]: text }); if (errors[f.key]) setErrors({ ...errors, [f.key]: undefined }); }}
            keyboardType={f.keyboard || 'default'} multiline={f.multiline}
            autoCapitalize={f.keyboard === 'email-address' ? 'none' : undefined}
            {...getFieldProps(f.key, handleSave)} />
        )}
      </View>
    </FormScreen>);

};


export default ClubProfileScreen;
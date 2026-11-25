import React, { useState, useEffect, useLayoutEffect, useCallback } from 'react';
import { View, ScrollView, Platform } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import legendsApi from '../services/LegendsApi';
import { useFocusOrder } from '../utils/keyboard';
import { showToast } from '../components/Toast';
import { HeaderAction } from '../components/ScreenHeader';
import EmptyState, { LoadingState } from '../components/EmptyState';
import { SectionCard, TextField, TextArea, useCreateStyles } from '../components/create';
import useUnsavedChangesGuard from '../utils/useUnsavedChangesGuard';
import { haptic } from '../utils/haptics';

// Edit Team — on the same form kit as Create Team, so creating a team and then
// editing it look like one product. It was a column of unlabelled grey boxes
// with no placeholders, no grouping and a Save button below the fold.
//
// Save lives in the header so the keyboard can never cover it.

const ORDER = ['teamName', 'shortName', 'foundedYear', 'city', 'state', 'country', 'homeGround', 'teamColors', 'website', 'bio', 'achievements'];
const EMPTY = {
  teamName: '', shortName: '', website: '', city: '', state: '', country: '', homeGround: '',
  teamColors: '', bio: '', achievements: '', foundedYear: '',
};
const THIS_YEAR = new Date().getFullYear();

function validate(p) {
  const e = {};
  if (!p.teamName.trim()) e.teamName = 'A team needs a name';
  if (p.shortName.trim().length > 6) e.shortName = 'Keep it to 6 characters or fewer';
  if (p.foundedYear) {
    const y = Number(p.foundedYear);
    if (!/^\d{4}$/.test(p.foundedYear) || y < 1800 || y > THIS_YEAR) e.foundedYear = `A year between 1800 and ${THIS_YEAR}`;
  }
  if (p.website.trim() && !/^(https?:\/\/)?[^\s.]+\.[^\s]{2,}$/i.test(p.website.trim())) e.website = 'That doesn’t look like a web address';
  return e;
}

const EditTeamProfileScreen = ({ navigation, route }) => {
  const DS = useTheme().colors;
  const s = useCreateStyles();
  const { teamId } = route.params || {};
  const [loading, setLoading] = useState(!!teamId);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});
  const [p, setP] = useState(EMPTY);
  const field = useFocusOrder(ORDER);
  const set = (k) => (v) => {
    setP((prev) => ({ ...prev, [k]: v }));
    if (errors[k]) setErrors((prev) => ({ ...prev, [k]: undefined }));
  };

  const loadTeam = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    const res = await legendsApi.getTeam(teamId);
    if (res.success && res.data) {
      const t = res.data;
      setP({
        teamName: t.name || '', city: t.city || '', state: t.state || '',
        shortName: t.shortName || '', website: t.website || '',
        country: t.country || '', homeGround: t.homeGround || '',
        teamColors: t.colors || '', bio: t.bio || '',
        achievements: t.achievements || '',
        foundedYear: t.foundedYear ? String(t.foundedYear) : '',
      });
    } else {
      setLoadFailed(true);
    }
    setLoading(false);
  }, [teamId]);

  useEffect(() => { if (teamId) loadTeam(); }, [teamId, loadTeam]);

  // Back asks before discarding edits (baseline re-taken once the team has loaded).
  const { markSaved } = useUnsavedChangesGuard(p, { ready: !loading });

  const handleSave = useCallback(async () => {
    if (saving) return;
    const e = validate(p);
    setErrors(e);
    // Errors go under their fields (not a toast on top of them), and focus moves
    // to the first one — with eleven fields it is often scrolled out of view.
    if (Object.keys(e).length) {
      haptic.warn();
      field.focus(ORDER.find((k) => e[k]));
      return;
    }
    setSaving(true);
    const site = p.website.trim();
    const data = {
      name: p.teamName.trim(),
      shortName: p.shortName.trim().toUpperCase() || undefined,
      website: site ? (/^https?:\/\//i.test(site) ? site : `https://${site}`) : undefined,
      city: p.city.trim() || undefined,
      state: p.state.trim() || undefined,
      country: p.country.trim() || undefined,
      homeGround: p.homeGround.trim() || undefined,
      colors: p.teamColors.trim() || undefined,
      bio: p.bio.trim() || undefined,
      achievements: p.achievements.trim() || undefined,
      foundedYear: p.foundedYear ? parseInt(p.foundedYear, 10) : undefined,
    };
    const res = teamId ? await legendsApi.updateTeam(teamId, data) : await legendsApi.createTeam(data);
    setSaving(false);
    if (!res.success) { showToast(res.error || 'Couldn’t save the team', 'error'); return; }
    showToast('Team saved', 'success');
    markSaved();
    navigation.goBack();
  }, [p, saving, teamId, markSaved, navigation, field]);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: true,
      headerTitle: 'Edit Team',
      headerSubtitle: p.teamName || undefined,
      headerRight: loading || loadFailed ? undefined
        : () => <HeaderAction icon="check" label="Save" busy={saving} onPress={handleSave} />,
    });
  }, [navigation, p.teamName, loading, loadFailed, saving, handleSave]);

  if (loading) return <LoadingState label="Loading team…" />;
  if (loadFailed) {
    return (
      <View style={{ flex: 1, backgroundColor: DS.bg, justifyContent: 'center' }}>
        <EmptyState icon="cloud-off-outline" title="Couldn't load this team"
          subtitle="Check your connection and try again."
          action={{ label: 'Try again', icon: 'refresh', onPress: loadTeam }} />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: DS.bg }}
      contentContainerStyle={[s.body, { paddingBottom: 48 }]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}>

      <SectionCard title="The team" icon="shield-outline">
        <TextField label="Team name" required value={p.teamName} onChangeText={set('teamName')}
          error={errors.teamName} placeholder="e.g. Mumbai Warriors" autoCapitalize="words" {...field('teamName')} />
        <TextField label="Short name" value={p.shortName} onChangeText={set('shortName')} error={errors.shortName}
          placeholder="e.g. MWR" autoCapitalize="characters" maxLength={6}
          helper="Shown where the full name won’t fit — scorecards, fixture lists" {...field('shortName')} />
        <TextField label="Founded" value={p.foundedYear} onChangeText={(v) => set('foundedYear')(v.replace(/\D/g, ''))}
          error={errors.foundedYear} placeholder={`e.g. ${THIS_YEAR - 5}`} keyboardType="number-pad" maxLength={4}
          last {...field('foundedYear')} />
      </SectionCard>

      <SectionCard title="Where you play" icon="map-marker-outline">
        <TextField label="City or town" value={p.city} onChangeText={set('city')} placeholder="e.g. Porur"
          autoCapitalize="words" {...field('city')} />
        <TextField label="State" value={p.state} onChangeText={set('state')} placeholder="e.g. Tamil Nadu"
          autoCapitalize="words" {...field('state')} />
        <TextField label="Country" value={p.country} onChangeText={set('country')} placeholder="e.g. India"
          autoCapitalize="words" {...field('country')} />
        <TextField label="Home ground" value={p.homeGround} onChangeText={set('homeGround')}
          placeholder="Where you usually play" autoCapitalize="words" last {...field('homeGround')} />
      </SectionCard>

      <SectionCard title="Identity" icon="palette-outline">
        <TextField label="Team colours" value={p.teamColors} onChangeText={set('teamColors')}
          placeholder="e.g. Navy and gold" {...field('teamColors')} />
        <TextField label="Website" value={p.website} onChangeText={set('website')} error={errors.website}
          placeholder="https://" autoCapitalize="none" autoCorrect={false} keyboardType="url" last {...field('website')} />
      </SectionCard>

      <SectionCard title="About" icon="text-box-outline">
        <TextArea label="Bio" value={p.bio} onChangeText={set('bio')} maxLength={500}
          placeholder="Who you are, how you play, who’s welcome" {...field('bio')} />
        <TextArea label="Achievements" value={p.achievements} onChangeText={set('achievements')} maxLength={500}
          placeholder="Titles, records, memorable wins" last {...field('achievements', handleSave)} />
      </SectionCard>
    </ScrollView>
  );
};

export default EditTeamProfileScreen;

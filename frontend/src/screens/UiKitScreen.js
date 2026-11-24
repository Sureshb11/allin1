// UI kit — every design-system primitive on one screen, with a theme switcher,
// so a change to a token or primitive can be checked in dark, light and
// sunlight in seconds. Dev builds only (Explore → "UI kit").
import React, { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { space, type, TYPE_ROLES } from '../theme/tokens';
import ScreenHeader from '../components/ScreenHeader';
import { showToast } from '../components/Toast';
import {
  AppText, Button, IconButton, Card, ListRow, Avatar, Chip, StatusPill, Skeleton, SearchBar, TextField, Tabs, Sheet, Steps,
} from '../components/ui';

function Section({ title, children }) {
  return (
    <View style={{ gap: space.md, marginTop: space.xxl }}>
      <AppText variant="micro" tone="muted" upper style={{ paddingHorizontal: space.lg }}>{title}</AppText>
      {children}
    </View>
  );
}
const Pad = ({ children, row, style }) => (
  <View style={[{ paddingHorizontal: space.lg, gap: space.sm }, row && { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }, style]}>{children}</View>
);

export default function UiKitScreen({ navigation }) {
  const { colors: DS, mode, setMode } = useTheme();
  const insets = useSafeAreaInsets();
  const sheet = useRef(null);
  const [seg, setSeg] = useState('players');
  const [under, setUnder] = useState('wins');
  const [pill, setPill] = useState('rankings');
  const [chip, setChip] = useState('all');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <View style={{ flex: 1, backgroundColor: DS.bg }}>
      <ScreenHeader title="UI kit" subtitle={`Design system v2 · ${mode}`} onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 120 }}>
        <Section title="Theme">
          <Tabs variant="segmented" value={mode} onChange={setMode} style={{ marginHorizontal: space.lg }}
            items={[{ key: 'dark', label: 'Dark', icon: 'weather-night' }, { key: 'light', label: 'Light', icon: 'white-balance-sunny' },
              { key: 'sunlight', label: 'Sunlight', icon: 'brightness-7' }]} />
        </Section>

        <Section title="Type — 12 roles">
          <Pad>
            {TYPE_ROLES.map((r) => (
              <View key={r} style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.md }}>
                <AppText variant="caption" tone="muted" style={{ width: 78 }}>{r} {type[r].fontSize}</AppText>
                <AppText variant={r} numberOfLines={1} style={{ flex: 1 }}>{r === 'display' ? '153/4' : 'Local Legends'}</AppText>
              </View>
            ))}
          </Pad>
        </Section>

        <Section title="Buttons">
          <Pad row>
            <Button label="Start match" icon="cricket" />
            <Button label="Cancel" variant="secondary" />
            <Button label="See all" variant="ghost" icon="chevron-right" iconRight size="sm" />
          </Pad>
          <Pad row>
            <Button label="Delete team" variant="destructive" size="sm" icon="trash-can-outline" />
            <Button label="Save" loading={busy} onPress={() => { setBusy(true); setTimeout(() => setBusy(false), 1500); }} />
            <Button label="Disabled" disabled />
          </Pad>
          <Pad><Button label="Go live" size="lg" icon="broadcast" fullWidth /></Pad>
        </Section>

        <Section title="Feedback">
          <Pad row>
            <Button label="Saved" size="sm" variant="secondary" onPress={() => showToast('Profile updated.', 'success')} />
            <Button label="Error" size="sm" variant="secondary" onPress={() => showToast('Check your connection and try again.', 'error', 3200, { title: 'Couldn’t save' })} />
            <Button label="With undo" size="sm" variant="secondary"
              onPress={() => showToast('Removed from saved', 'info', 2600, { action: { label: 'Undo', onPress: () => showToast('Back in saved', 'success') } })} />
          </Pad>
        </Section>

        <Section title="Icon buttons">
          <Pad row>
            <IconButton icon="share-variant" label="Share" />
            <IconButton icon="bell-outline" label="Notifications" badge={5} />
            <IconButton icon="close" label="Close" variant="filled" />
            <IconButton icon="heart" label="Like" variant="tinted" selected />
          </Pad>
        </Section>

        <Section title="Steps">
          <Pad>
            <Steps current={0} />
            <Steps current={2} />
          </Pad>
        </Section>

        <Section title="Status">
          <Pad row>
            {['live', 'scheduled', 'completed', 'break', 'abandoned', 'registration', 'pending_payment', 'confirmed', 'declined'].map((s) => <StatusPill key={s} status={s} />)}
          </Pad>
        </Section>

        <Section title="Tabs and chips">
          <Tabs variant="pills" value={pill} onChange={setPill}
            items={[{ key: 'stats', label: 'My Stats', icon: 'chart-line' }, { key: 'rankings', label: 'Rankings', icon: 'podium' },
              { key: 'scout', label: 'Scout', icon: 'telescope' }, { key: 'grounds', label: 'Grounds', icon: 'earth' }]} />
          <Tabs variant="segmented" value={seg} onChange={setSeg} style={{ marginHorizontal: space.lg }}
            items={[{ key: 'players', label: 'Players' }, { key: 'teams', label: 'Teams' }]} />
          <Tabs variant="underline" value={under} onChange={setUnder}
            items={[{ key: 'wins', label: 'Wins' }, { key: 'pct', label: 'Win %' }, { key: 'runs', label: 'Runs' }]} />
          <Pad row>
            <Chip label="Everywhere" icon="earth" selected={chip === 'all'} onPress={() => setChip('all')} />
            <Chip label="Chennai" icon="map-marker-outline" selected={chip === 'chn'} onPress={() => setChip('chn')} />
            <Chip label="Filters" icon="tune-variant" count={2} onPress={() => sheet.current?.present()} />
          </Pad>
        </Section>

        <Section title="Cards and rows">
          <Pad>
            <Card level={1}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <StatusPill status="live" />
                <AppText variant="caption" tone="muted">T20 · Chennai</AppText>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: space.md }}>
                <View style={{ gap: space.xs }}>
                  <AppText variant="headline">D-Vigo-S XI</AppText>
                  <AppText variant="title2" tabular>153/4 <AppText variant="footnote" tone="muted">(17.2)</AppText></AppText>
                </View>
                <Avatar name="D-Vigo-S XI" size={48} shape="rounded" />
              </View>
            </Card>
            <Card level={2} onPress={() => {}} accessibilityLabel="Tournament card">
              <AppText variant="subhead">Level 2, pressable</AppText>
              <AppText variant="footnote" tone="muted">Springs on press</AppText>
            </Card>
          </Pad>
          <Card padding="none" style={{ marginHorizontal: space.lg }}>
            <ListRow title="Chennai Chargers" subtitle="6 matches · 4W · 2L" avatar={{ name: 'Chennai Chargers' }} trailing="4" chevron divider onPress={() => {}} />
            <ListRow icon="bell-outline" title="Notifications" trailing="On" divider onPress={() => {}} />
            <ListRow icon="logout" title="Log out" tone="danger" onPress={() => {}} />
          </Card>
        </Section>

        <Section title="Avatars">
          <Pad row>
            <Avatar name="Rahul Dev" size={56} />
            <Avatar name="QA Test XI A" size={44} shape="rounded" />
            <Avatar name="Silver Caps" size={40} ring />
            <Avatar name="Arun" size={28} />
          </Pad>
        </Section>

        <Section title="Fields">
          <Pad style={{ gap: space.lg }}>
            <SearchBar placeholder="Search teams" />
            <TextField label="Team name" value={name} onChangeText={setName} required placeholder="e.g. Chennai Chargers"
              helper="Shown on scorecards" maxLength={30} />
            <TextField label="UPI ID" value="rahul@" error="That doesn't look like a UPI ID" icon="bank-outline" />
          </Pad>
        </Section>

        <Section title="Loading">
          <Pad>
            <Skeleton.Row />
            <Skeleton.Text lines={3} />
            <Skeleton height={120} radius={16} />
          </Pad>
          <Skeleton.List rows={2} />
          <Skeleton.List card rows={1} avatar={0} />
        </Section>
      </ScrollView>

      <Sheet ref={sheet} title="Filters" subtitle="2 active" footer={<Button label="Show 12 teams" fullWidth onPress={() => sheet.current?.dismiss()} />}>
        <View style={{ paddingHorizontal: space.xl, gap: space.md }}>
          <AppText variant="footnote" tone="muted">Season</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {['2026', '2025', 'All time'].map((y, i) => <Chip key={y} label={y} selected={i === 0} />)}
          </View>
        </View>
      </Sheet>
    </View>
  );
}

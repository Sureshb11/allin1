// A club's page: crest, details, teams and members, with Join / Leave.
// What the viewer may do comes from the server (`club.viewer`, from
// lib/clubAccess.js), so the screen never guesses at powers. docs/CLUBS.md.
//
//   owner   edits, adds/removes teams, changes roles, removes members
//   admin   edits, adds/removes teams
//   member  leaves
import { useState, useCallback, useLayoutEffect, useRef } from 'react';
import { View, StyleSheet, ScrollView, RefreshControl, Linking, Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import legendsApi from '../services/LegendsApi';
import EmptyState from '../components/EmptyState';
import { HeaderAction } from '../components/ScreenHeader';
import { AppText, Avatar, Button, Card, IconButton, ListRow, Sheet, Skeleton } from '../components/ui';
import { showToast } from '../components/Toast';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { radius, space } from '../theme/tokens';
import { fmtDate, plural } from '../utils/format';

const ROLE_LABEL = { owner: 'Owner', admin: 'Admin', member: 'Member' };
const personName = (u) => [u?.firstName, u?.lastName].filter(Boolean).join(' ') || 'Player';
const telOf = (s) => String(s || '').replace(/[^\d+]/g, '');

export default function ClubDetailScreen({ navigation, route }) {
  const { clubId, name: initialName } = route.params || {};
  const DS = useTheme().colors;
  const styles = useThemedStyles(makeStyles);
  const [club, setClub] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);       // null | 'missing' | 'failed'
  const [busy, setBusy] = useState(false);        // join / leave in flight
  const [attachable, setAttachable] = useState(null);
  const teamSheet = useRef(null);
  const can = club?.viewer || {};

  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: true,
      headerTitle: 'Club',
      headerRight: can.canEdit
        ? <HeaderAction icon="pencil-outline" label="Edit" accessibilityLabel="Edit club"
            onPress={() => navigation.navigate('ClubProfile', { clubId })} />
        : undefined,
    });
  }, [navigation, can.canEdit, clubId]);

  const load = useCallback(async () => {
    const res = await legendsApi.getClub(clubId);
    if (res.success) { setClub(res.data); setError(null); return; }
    // Keep the page on screen when a refresh fails; say so instead.
    if (/not found/i.test(res.error || '')) setError('missing');
    else if (club) showToast(res.error || 'Couldn’t refresh the club', 'error');
    else setError('failed');
  }, [clubId, club]);

  // Reload on focus: you may be back from editing it.
  const loadRef = useRef(load);
  loadRef.current = load;
  useFocusEffect(useCallback(() => {
    loadRef.current().finally(() => setLoading(false));
  }, []));

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };
  const retry = () => { setError(null); setLoading(true); load().finally(() => setLoading(false)); };

  // ── Membership ────────────────────────────────────────────────────────────
  const join = async () => {
    if (!legendsApi.token) { showToast('Sign in to join a club', 'error'); return; }
    setBusy(true);
    const res = await legendsApi.joinClub(clubId);
    setBusy(false);
    if (!res.success) { showToast(res.error || 'Couldn’t join the club', 'error'); return; }
    showToast(`You’re a member of ${club.name}`, 'success');
    load();
  };

  const doLeave = async () => {
    setBusy(true);
    const res = await legendsApi.leaveClub(clubId);
    setBusy(false);
    if (!res.success) { showToast(res.error || 'Couldn’t leave the club', 'error'); return; }
    // A plain member can rejoin with one tap; an admin would come back as a member.
    showToast(`You left ${club.name}`, 'success', 5000,
      can.isAdmin ? {} : { action: { label: 'Undo', onPress: join } });
    load();
  };

  const leave = () => {
    if (!can.isAdmin) { doLeave(); return; }
    Alert.alert('Leave the club?', 'You’ll lose admin rights. Only the owner can give them back.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: doLeave },
    ]);
  };

  // ── Members (owner only) ──────────────────────────────────────────────────
  const manageMember = (m) => {
    const who = personName(m.user);
    const toRole = m.role === 'admin' ? 'member' : 'admin';
    Alert.alert(who, ROLE_LABEL[m.role], [
      { text: toRole === 'admin' ? 'Make admin' : 'Make member', onPress: async () => {
        const res = await legendsApi.setClubMemberRole(clubId, m.userId, toRole);
        if (!res.success) { showToast(res.error || 'Couldn’t change their role', 'error'); return; }
        showToast(toRole === 'admin' ? `${who} is now an admin` : `${who} is now a member`, 'success');
        load();
      } },
      { text: 'Remove from club', style: 'destructive', onPress: async () => {
        const res = await legendsApi.removeClubMember(clubId, m.userId);
        if (!res.success) { showToast(res.error || 'Couldn’t remove them', 'error'); return; }
        showToast(`${who} was removed`, 'success');
        load();
      } },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  // ── Teams (admins) ────────────────────────────────────────────────────────
  const openAddTeam = async () => {
    setAttachable(null);
    teamSheet.current?.present();
    const res = await legendsApi.getAttachableClubTeams(clubId);
    setAttachable(res.success ? res.data : { error: res.error });
  };

  const attach = async (team) => {
    teamSheet.current?.dismiss();
    const res = await legendsApi.attachClubTeam(clubId, team.id);
    if (!res.success) { showToast(res.error || 'Couldn’t add the team', 'error'); return; }
    showToast(`${team.name} now plays for ${club.name}`, 'success');
    load();
  };

  const detach = async (team) => {
    const res = await legendsApi.detachClubTeam(clubId, team.id);
    if (!res.success) { showToast(res.error || 'Couldn’t remove the team', 'error'); return; }
    showToast(`${team.name} left the club`, 'success', 5000, { action: { label: 'Undo', onPress: () => attach(team) } });
    load();
  };

  // ── States ────────────────────────────────────────────────────────────────
  if (loading && !club) {
    return <View style={styles.container}><Skeleton.List rows={6} avatar={48} /></View>;
  }
  if (error === 'missing') {
    return (
      <View style={styles.container}>
        <EmptyState icon="shield-off-outline" title="Club not found" subtitle="It may have been deleted."
          action={{ label: 'Back', onPress: () => navigation.goBack() }} />
      </View>
    );
  }
  if (error === 'failed' || !club) {
    return (
      <View style={styles.container}>
        <EmptyState icon="cloud-off-outline" title={`Couldn't load ${initialName || 'the club'}`}
          subtitle="Check your connection and try again." action={{ label: 'Try again', icon: 'refresh', onPress: retry }} />
      </View>
    );
  }

  const where = [club.city, club.state, club.country].filter(Boolean).join(', ');
  const facilities = Array.isArray(club.facilities) ? club.facilities : [];
  const details = [
    club.president && { icon: 'account-star-outline', title: club.president, subtitle: 'President' },
    club.secretary && { icon: 'account-tie-outline', title: club.secretary, subtitle: 'Secretary' },
    club.membershipFee && { icon: 'cash', title: club.membershipFee, subtitle: 'Membership fee' },
    club.address && { icon: 'map-marker-outline', title: club.address, subtitle: where || 'Address' },
    club.phone && { icon: 'phone-outline', title: club.phone, subtitle: 'Call', onPress: () => Linking.openURL(`tel:${telOf(club.phone)}`).catch(() => {}) },
    club.email && { icon: 'email-outline', title: club.email, subtitle: 'Email', onPress: () => Linking.openURL(`mailto:${club.email}`).catch(() => {}) },
    club.website && { icon: 'web', title: club.website.replace(/^https?:\/\//, ''), subtitle: 'Website', onPress: () => Linking.openURL(club.website).catch(() => {}) },
  ].filter(Boolean);

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.body}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}>

        {/* Crest, name and the one thing you can do here */}
        <Card level={1}>
          <View style={styles.hero}>
            <Avatar name={club.name} uri={club.logoUrl} size={72} shape="rounded" />
            <View style={{ flex: 1, minWidth: 0, gap: space.xxs }}>
              <AppText variant="title2" numberOfLines={2}>{club.name}</AppText>
              {!!(where || club.foundedYear) && (
                <AppText variant="footnote" tone="muted" numberOfLines={2}>
                  {[where, club.foundedYear ? `Est. ${club.foundedYear}` : null].filter(Boolean).join(' · ')}
                </AppText>
              )}
              <AppText variant="footnote" tone="secondary">
                {[plural(club.memberCount || 0, 'member'), plural(club.teamCount || 0, 'team')].join(' · ')}
              </AppText>
            </View>
          </View>
          <View style={{ marginTop: space.lg }}>
            {can.isOwner ? (
              <AppText variant="footnote" tone="accent" weight="700">You run this club</AppText>
            ) : can.isMember ? (
              <Button label={can.isAdmin ? 'Leave club (you’re an admin)' : 'Leave club'} variant="secondary" tone="danger"
                fullWidth loading={busy} onPress={leave} />
            ) : (
              <Button label="Join club" icon="account-plus-outline" fullWidth loading={busy} onPress={join} />
            )}
          </View>
        </Card>

        {!!club.bio && (
          <Section title="About">
            <Card level={1}><AppText variant="body" tone="secondary">{club.bio}</AppText></Card>
          </Section>
        )}

        {(details.length > 0 || facilities.length > 0) && (
          <Section title="Details">
            <Card level={1} padding="none">
              {details.map((d, i) => (
                <ListRow key={d.subtitle} icon={d.icon} title={d.title} subtitle={d.subtitle} numberOfLines={2}
                  onPress={d.onPress} chevron={!!d.onPress} divider={i < details.length - 1 || facilities.length > 0}
                  accessibilityLabel={`${d.subtitle}: ${d.title}`} />
              ))}
              {facilities.length > 0 && (
                <View style={styles.facilities}>
                  <AppText variant="footnote" tone="muted" style={{ width: '100%' }}>Facilities</AppText>
                  {facilities.map((f) => (
                    <View key={f} style={styles.tag}><AppText variant="caption" tone="secondary">{f}</AppText></View>
                  ))}
                </View>
              )}
            </Card>
          </Section>
        )}

        <Section title={`Teams · ${club.teams.length}`}
          action={can.canAttachTeams ? <Button label="Add a team" variant="ghost" size="sm" icon="plus" onPress={openAddTeam} /> : null}>
          {club.teams.length ? (
            <Card level={1} padding="none">
              {club.teams.map((t, i) => (
                <ListRow key={t.id} title={t.name} subtitle={t.city || undefined}
                  avatar={{ name: t.shortName || t.name, uri: t.logoUrl, shape: 'rounded' }}
                  onPress={() => navigation.navigate('TeamProfile', { teamId: t.id })}
                  divider={i < club.teams.length - 1}
                  trailing={can.canAttachTeams
                    ? <IconButton icon="close" size={32} label={`Remove ${t.name} from the club`} onPress={() => detach(t)} />
                    : undefined}
                  chevron={!can.canAttachTeams} />
              ))}
            </Card>
          ) : (
            <Card level={1}>
              <EmptyState compact icon="account-group-outline" title="No teams yet"
                subtitle={can.canAttachTeams ? 'Add the teams you run so players see who plays for the club.' : 'The club hasn’t added its teams yet.'} />
            </Card>
          )}
        </Section>

        <Section title={`Members · ${club.members.length}`}>
          <Card level={1} padding="none">
            {club.members.map((m, i) => {
              const you = m.userId === can.userId;
              const manageable = can.canManageMembers && m.role !== 'owner';
              return (
                <ListRow key={m.userId}
                  title={you ? `${personName(m.user)} (you)` : personName(m.user)}
                  subtitle={`${ROLE_LABEL[m.role] || 'Member'} · joined ${fmtDate(m.joinedAt)}`}
                  avatar={{ name: personName(m.user), uri: m.user?.avatarUrl }}
                  divider={i < club.members.length - 1}
                  trailing={manageable
                    ? <IconButton icon="dots-horizontal" size={32} label={`Manage ${personName(m.user)}`} onPress={() => manageMember(m)} />
                    : undefined} />
              );
            })}
          </Card>
        </Section>
      </ScrollView>

      <Sheet ref={teamSheet} title="Add a team" subtitle={`Teams you run, to play for ${club.name}`}>
        <View style={styles.sheetBody}>
          {attachable === null ? <Skeleton.List rows={3} avatar={40} /> : attachable.error ? (
            <EmptyState compact icon="cloud-off-outline" title="Couldn't load your teams" subtitle={attachable.error}
              action={{ label: 'Try again', icon: 'refresh', onPress: openAddTeam }} />
          ) : attachable.length === 0 ? (
            <EmptyState compact icon="account-group-outline" title="No teams to add"
              subtitle={`Teams you own or are an admin of, in ${club.sport}, show up here.`} />
          ) : attachable.map((t) => (
            <ListRow key={t.id} title={t.name} subtitle={t.clubId ? 'Moves from its current club' : t.city || undefined}
              avatar={{ name: t.shortName || t.name, uri: t.logoUrl, shape: 'rounded' }}
              trailing={<AppText variant="callout" tone="accent" weight="700">Add</AppText>}
              onPress={() => attach(t)} accessibilityLabel={`Add ${t.name} to the club`} />
          ))}
        </View>
      </Sheet>
    </View>
  );
}

function Section({ title, action, children }) {
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 32 }}>
        <AppText variant="footnote" weight="800" tone="muted" upper style={{ flex: 1 }}>{title}</AppText>
        {action}
      </View>
      {children}
    </View>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  body: { padding: space.lg, gap: space.xl, paddingBottom: space['5xl'] * 2 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  facilities: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, padding: space.lg },
  tag: { paddingHorizontal: space.md, paddingVertical: space.xs, borderRadius: radius.full, backgroundColor: DS.surfaceHigh },
  sheetBody: { paddingHorizontal: space.xl, paddingBottom: space.xl, gap: space.xs },
});

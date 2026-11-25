// MatchSetupScreen — pre-match setup for every sport except cricket.
//
// Football (and the rest) used to jump straight from "create match" into
// scoring, with no squads recorded at all — so a goal could never be attributed
// to a player, and the coin toss simply wasn't captured. Cricket has had this
// via TossLineupScreen, but that screen is bat-or-bowl shaped (bat-flip
// animation, "elected to bat", batting/bowling sides on the innings), so it
// can't be reused as-is.
//
// Two steps, both real:
//   1. Coin toss — who won, and what they chose. Sport-agnostic wording.
//   2. Squads — tap to include/exclude; the whole roster is pre-selected, since
//      that is the common case for a local match.
//
// Saved via POST /matches/:id/setup, which also puts the match live.

import { useEffect, useState, useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { roleLabel } from '../utils/squadOrder';
import legendsApi from '../services/LegendsApi';
import { useTheme } from '../theme/ThemeContext';
import { haptic } from '../utils/haptics';

import { showToast } from '../components/Toast';
import ScreenHeader from '../components/ScreenHeader';
import EmptyState from '../components/EmptyState';
import { Button, Skeleton } from '../components/ui';
import { space, type, radius as radiusScale } from '../theme/tokens';
// Squad caps by sport. Generous enough to cover subs; a local side rarely
// fields the full bench, so this is an upper bound, not a requirement.
const SQUAD_MAX = {
  football: 18, hockey: 18, kabaddi: 12, basketball: 12, volleyball: 14,
  handball: 14, khokho: 12, tennis: 2, badminton: 4, tabletennis: 4,
  squash: 2, pickleball: 4,
};

// What the toss winner actually picks, per sport.
const TOSS_CHOICES = {
  football: ['Kick off', 'Choose ends'],
  hockey:   ['Push back', 'Choose ends'],
  kabaddi:  ['Raid first', 'Choose court'],
  default:  ['Start', 'Choose ends'],
};

export default function MatchSetupScreen({ route, navigation }) {
  const { colors: DS } = useTheme();
  const s = useMemo(() => makeStyles(DS), [DS]);

  const { matchId, team1, team2, team1Id, team2Id, sport, matchType, venue } = route.params || {};
  const sportId = sport?.id || 'football';
  const maxSquad = SQUAD_MAX[sportId] || 15;
  const choices = TOSS_CHOICES[sportId] || TOSS_CHOICES.default;

  const [rosters, setRosters] = useState({ [team1Id]: [], [team2Id]: [] });
  const [xi, setXI] = useState({ [team1Id]: [], [team2Id]: [] });
  const [activeTeam, setActiveTeam] = useState(team1Id);
  const [tossWinner, setTossWinner] = useState(null);   // nothing preset — record the real toss
  const [choice, setChoice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  // A failed roster load is not an empty team: it used to read "No players in
  // this team yet", and Start would then refuse for want of a squad.
  const [loadError, setLoadError] = useState(false);
  const [reload, setReload] = useState(0);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all([
      legendsApi.getPlayers({ teamId: team1Id }),
      legendsApi.getPlayers({ teamId: team2Id }),
    ]).then(([r1, r2]) => {
      if (!alive) return;
      setLoadError(!r1.success || !r2.success);
      const a = r1.success ? r1.data : [];
      const b = r2.success ? r2.data : [];
      setRosters({ [team1Id]: a, [team2Id]: b });
      // Pre-select the squad up to the cap — the usual case is "everyone plays".
      setXI({
        [team1Id]: a.slice(0, maxSquad).map((p) => p.id),
        [team2Id]: b.slice(0, maxSquad).map((p) => p.id),
      });
      setLoading(false);
    });
    return () => { alive = false; };
  }, [team1Id, team2Id, maxSquad, reload]);

  const toggle = (teamId, playerId) => {
    haptic.tick?.();
    setXI((cur) => {
      const list = cur[teamId] || [];
      if (list.includes(playerId)) return { ...cur, [teamId]: list.filter((id) => id !== playerId) };
      if (list.length >= maxSquad) {
        showToast(`You can pick up to ${maxSquad} players. Remove one first.`, 'error', 3400, { title: 'Squad full' });
        return cur;
      }
      return { ...cur, [teamId]: [...list, playerId] };
    });
  };

  const start = async () => {
    if (!tossWinner || !choice) return showToast('Pick who won the toss and what they chose.', 'info', 3400, { title: 'Record the toss' });
    const a = xi[team1Id] || [], b = xi[team2Id] || [];
    if (!a.length || !b.length) return showToast('Both teams need at least one player.', 'info', 3400, { title: 'Squads needed' });

    setSaving(true);
    const res = await legendsApi.submitMatchSetup(matchId, {
      tossWinnerId: tossWinner,
      choice,
      squads: [{ teamId: team1Id, playerIds: a }, { teamId: team2Id, playerIds: b }],
    });
    setSaving(false);
    if (!res.success) return showToast(res.error || 'Please try again.', 'error', 3400, { title: 'Could not start' });

    navigation.replace('SportScoring', {
      match: {
        id: matchId, team1, team2, team1Id, team2Id,
        venue, matchType, sport: sportId,
      },
      sport,
    });
  };

  const teamName = (id) => (id === team1Id ? team1 : team2);
  const roster = rosters[activeTeam] || [];
  const picked = xi[activeTeam] || [];

  if (loading) {
    // Header stays up while loading so there's always a way back.
    return (
      <View style={{ flex: 1, backgroundColor: DS.bg }}>
        <ScreenHeader title="Match setup" />
        <View style={{ padding: space.lg }}><Skeleton.List rows={8} avatar={0} /></View>
      </View>
    );
  }

  return (
    <View style={s.root}>
      <ScreenHeader title="Match setup" subtitle={`${team1} vs ${team2}`} />

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
        {/* ── 1. Toss ── */}
        <Text style={s.stepLabel}>1 · TOSS</Text>
        <Text style={s.hint}>Who won the toss?</Text>
        <View style={s.row} accessibilityRole="radiogroup">
          {[team1Id, team2Id].map((id) => (
            <TouchableOpacity key={id} activeOpacity={0.85}
              style={[s.pick, tossWinner === id && s.pickOn]}
              accessibilityRole="radio" accessibilityState={{ checked: tossWinner === id }}
              onPress={() => { haptic.tick?.(); setTossWinner(id); }}>
              <Text style={[s.pickTxt, tossWinner === id && s.pickTxtOn]} numberOfLines={2}>{teamName(id)}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {!!tossWinner && (
          <>
            <Text style={s.hint}>They chose to…</Text>
            <View style={s.row} accessibilityRole="radiogroup">
              {choices.map((c) => (
                <TouchableOpacity key={c} activeOpacity={0.85}
                  accessibilityRole="radio" accessibilityState={{ checked: choice === c }}
                  style={[s.pick, choice === c && s.pickOn]}
                  onPress={() => { haptic.tick?.(); setChoice(c); }}>
                  <Text style={[s.pickTxt, choice === c && s.pickTxtOn]}>{c}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}

        {/* ── 2. Squads ── */}
        <Text style={[s.stepLabel, { marginTop: 22 }]}>2 · SQUADS</Text>
        <View style={s.teamTabs}>
          {[team1Id, team2Id].map((id) => (
            <TouchableOpacity key={id} activeOpacity={0.85}
              style={[s.teamTab, activeTeam === id && s.teamTabOn]}
              accessibilityRole="tab" accessibilityState={{ selected: activeTeam === id }}
              accessibilityLabel={`${teamName(id)}, ${(xi[id] || []).length} of ${maxSquad} picked`}
              onPress={() => setActiveTeam(id)}>
              <Text style={[s.teamTabTxt, activeTeam === id && s.teamTabTxtOn]} numberOfLines={2}>
                {teamName(id)}
              </Text>
              <Text style={[s.teamTabCount, activeTeam === id && s.teamTabTxtOn]}>
                {(xi[id] || []).length}/{maxSquad}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {loadError && roster.length === 0 ? (
          <EmptyState compact icon="cloud-off-outline" title="Couldn't load the squads"
            subtitle="Check your connection and try again." action={{ label: 'Try again', onPress: () => setReload((n) => n + 1) }} />
        ) : roster.length === 0 ? (
          <EmptyState compact icon="account-multiple-plus-outline" title={`No players in ${teamName(activeTeam)} yet`}
            subtitle="Add them on the team page, then come back."
            action={{ label: 'Add players', onPress: () => navigation.navigate('TeamProfile', { teamId: activeTeam, initialTab: 'squad' }) }} />
        ) : (
          roster.map((p) => {
            const on = picked.includes(p.id);
            return (
              <TouchableOpacity key={p.id} activeOpacity={0.8}
                accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                accessibilityLabel={[p.name, roleLabel(p.role, sportId)].filter(Boolean).join(', ')}
                style={[s.playerRow, on && s.playerRowOn]}
                onPress={() => toggle(activeTeam, p.id)}>
                <View style={[s.check, on && s.checkOn]}>
                  {on && <Icon name="check" size={14} color={DS.onLime} />}
                </View>
                <Text style={[s.playerName, on && s.playerNameOn]} numberOfLines={2}>{p.name}</Text>
                {/* Same fold and the same silence as every other squad list. */}
                {!!roleLabel(p.role, sportId) && <Text style={s.playerRole}>{roleLabel(p.role, sportId)}</Text>}
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
        {/* Says what's missing instead of a toast after the tap. */}
        {(!tossWinner || !choice) && (
          <Text style={s.footHint}>{!tossWinner ? 'Pick who won the toss to start' : 'Pick what they chose to start'}</Text>
        )}
        <Button fullWidth size="lg" icon="play" label="Start match" loading={saving}
          disabled={!tossWinner || !choice} onPress={start} />
      </View>
    </View>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  root: { flex: 1, backgroundColor: DS.bg },  // ScreenHeader clears the status bar
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: DS.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingBottom: 10 },
  backBtn: { width: 38, height: 38, borderRadius: radiusScale.md, backgroundColor: DS.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: type.title3.fontSize, fontWeight: '900', color: DS.textPrimary, letterSpacing: 0.4 },

  stepLabel: { fontSize: type.micro.fontSize, fontWeight: '800', letterSpacing: 1.4, color: DS.lime, marginBottom: 8 },
  hint: { fontSize: type.footnote.fontSize, color: DS.textMuted, marginBottom: 8, marginTop: 6 },
  row: { flexDirection: 'row', gap: 10 },
  pick: {
    flex: 1, paddingVertical: 14, borderRadius: radiusScale.lg, alignItems: 'center',
    backgroundColor: DS.surface, borderWidth: 1.5, borderColor: DS.line,
  },
  pickOn: { borderColor: DS.lime, backgroundColor: DS.lime + '14' },
  pickTxt: { fontSize: type.callout.fontSize, fontWeight: '700', color: DS.textPrimary },
  pickTxtOn: { color: DS.lime },

  teamTabs: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  teamTab: {
    flex: 1, paddingVertical: 10, paddingHorizontal: 12, borderRadius: radiusScale.md,
    backgroundColor: DS.surface, borderWidth: 1, borderColor: DS.line, alignItems: 'center',
  },
  teamTabOn: { borderColor: DS.lime, backgroundColor: DS.lime + '14' },
  teamTabTxt: { fontSize: type.footnote.fontSize, fontWeight: '700', color: DS.textPrimary },
  teamTabTxtOn: { color: DS.lime },
  teamTabCount: { fontSize: type.micro.fontSize, color: DS.textMuted, marginTop: 2 },

  playerRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14,
    borderRadius: radiusScale.md, backgroundColor: DS.surface, borderWidth: 1, borderColor: DS.line, marginBottom: 8,
  },
  playerRowOn: { borderColor: DS.lime + '66', backgroundColor: DS.lime + '0F' },
  check: {
    width: 22, height: 22, borderRadius: radiusScale.sm, borderWidth: 1.5, borderColor: DS.line,
    alignItems: 'center', justifyContent: 'center',
  },
  checkOn: { backgroundColor: DS.lime, borderColor: DS.lime },
  playerName: { flex: 1, fontSize: type.subhead.fontSize, fontWeight: '600', color: DS.textPrimary },
  playerNameOn: { color: DS.textPrimary },
  playerRole: { fontSize: type.micro.fontSize, color: DS.textMuted },
  empty: { color: DS.textMuted, fontSize: type.footnote.fontSize, textAlign: 'center', paddingVertical: 24 },

  footer: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    paddingHorizontal: space.lg, paddingTop: space.md, backgroundColor: DS.bg, borderTopWidth: 1, borderColor: DS.line,
  },
  footHint: { fontSize: type.footnote.fontSize, color: DS.textMuted, textAlign: 'center', marginBottom: space.sm },
  cta: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    height: 54, borderRadius: radiusScale.lg, backgroundColor: DS.lime,
  },
  ctaTxt: { fontSize: type.subhead.fontSize, fontWeight: '800', letterSpacing: 2, color: DS.onLime },
});

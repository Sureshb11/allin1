// BoundaryTracker — a tournament's 4s and 6s at a glance: the totals, how
// each side shared them, and who's hitting the most of each.
//
// The player boards (Most Sixes / Most Fours) already existed, buried in the
// full leaderboard index. Organisers run a boundary count as a headline — it's
// what gets announced at the presentation — so it gets its own card.
import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { fmtNumber } from '../utils/format';
import { type as typeScale, radius as radiusScale } from '../theme/tokens';

// Who leads a board, and how many share the lead.
function leader(rows, field) {
  const top = (rows || [])[0];
  if (!top || !(top[field] > 0)) return null;
  const tied = (rows || []).filter((r) => r[field] === top[field]).length - 1;
  return { name: top.name, value: top[field], tied };
}

export default function BoundaryTracker({ boundaries, sixesBoard, foursBoard, onOpenBoard }) {
  const DS = useTheme().colors;
  const s = useThemedStyles(makeStyles);
  const fours = boundaries?.fours || 0;
  const sixes = boundaries?.sixes || 0;
  if (fours + sixes === 0) return null;
  const teams = boundaries?.teams || [];
  const maxTeam = Math.max(1, ...teams.map((t) => t.fours + t.sixes));
  const sixLead = leader(sixesBoard, 'sixes');
  const fourLead = leader(foursBoard, 'fours');

  const Leader = ({ label, icon, color, lead, boardKey }) => (
    <Pressable onPress={() => onOpenBoard?.(boardKey)} disabled={!onOpenBoard}
      style={({ pressed }) => [s.leader, pressed && { opacity: 0.7 }]}
      accessibilityRole="button" accessibilityLabel={`${label}: ${lead.name}, ${lead.value}`}>
      <View style={[s.leaderIcon, { backgroundColor: color + '22' }]}>
        <Icon name={icon} size={16} color={color} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.leaderLabel}>{label}</Text>
        <Text style={s.leaderName} numberOfLines={1}>
          {lead.name}{lead.tied > 0 ? <Text style={s.tied}>{`  +${lead.tied} tied`}</Text> : null}
        </Text>
      </View>
      <Text style={[s.leaderValue, { color }]}>{lead.value}</Text>
      {!!onOpenBoard && <Icon name="chevron-right" size={18} color={DS.textMuted} />}
    </Pressable>
  );

  return (
    <View style={s.card}>
      <Text style={s.title}>BOUNDARY TRACKER</Text>

      <View style={s.totals}>
        <View style={s.total}>
          <Text style={[s.totalValue, { color: DS.lime }]}>{fmtNumber(fours)}</Text>
          <Text style={s.totalLabel}>Fours</Text>
        </View>
        <View style={s.total}>
          <Text style={[s.totalValue, { color: DS.coral }]}>{fmtNumber(sixes)}</Text>
          <Text style={s.totalLabel}>Sixes</Text>
        </View>
        <View style={s.total}>
          <Text style={s.totalValue}>{fmtNumber(fours * 4 + sixes * 6)}</Text>
          <Text style={s.totalLabel}>Runs in boundaries</Text>
        </View>
      </View>

      {teams.length > 0 && (
        <View style={{ gap: 10 }}>
          {teams.map((t) => {
            const total = t.fours + t.sixes;
            return (
              <View key={t.teamId || t.name}>
                <View style={s.teamRow}>
                  <Text style={s.teamName} numberOfLines={1}>{t.name}</Text>
                  <Text style={s.teamCounts}>
                    <Text style={{ color: DS.lime }}>{t.fours}</Text> × 4  ·  <Text style={{ color: DS.coral }}>{t.sixes}</Text> × 6
                  </Text>
                </View>
                {/* One bar per side, as long as its share of the busiest side's
                    boundaries, split into its fours and sixes. */}
                <View style={[s.track, { width: `${(total / maxTeam) * 100}%` }]}>
                  {t.fours > 0 && <View style={{ flex: t.fours, backgroundColor: DS.lime }} />}
                  {t.sixes > 0 && <View style={{ flex: t.sixes, backgroundColor: DS.coral }} />}
                </View>
              </View>
            );
          })}
        </View>
      )}

      {(sixLead || fourLead) && (
        <View style={s.leaders}>
          {sixLead && <Leader label="Most sixes" icon="arrow-up-bold" color={DS.coral} lead={sixLead} boardKey="sixes" />}
          {fourLead && <Leader label="Most fours" icon="arrow-right-bold" color={DS.lime} lead={fourLead} boardKey="fours" />}
        </View>
      )}
    </View>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  card: { backgroundColor: DS.surface, borderRadius: radiusScale.lg, borderWidth: 1, borderColor: DS.border, padding: 14, gap: 14, marginBottom: 20 },
  title: { fontSize: typeScale.micro.fontSize, fontWeight: '800', color: DS.textMuted, letterSpacing: 1 },
  totals: { flexDirection: 'row', gap: 8 },
  total: { flex: 1, backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.md, paddingVertical: 10, alignItems: 'center' },
  totalValue: { fontSize: typeScale.title2.fontSize, fontWeight: '900', color: DS.textPrimary },
  totalLabel: { fontSize: typeScale.micro.fontSize, color: DS.textMuted, marginTop: 2, textAlign: 'center' },
  teamRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 5, gap: 8 },
  teamName: { flex: 1, fontSize: typeScale.footnote.fontSize, fontWeight: '700', color: DS.textPrimary },
  teamCounts: { fontSize: typeScale.caption.fontSize, fontWeight: '700', color: DS.textMuted },
  track: { flexDirection: 'row', height: 8, borderRadius: radiusScale.full, overflow: 'hidden', minWidth: 8 },
  leaders: { gap: 8 },
  leader: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.md, paddingHorizontal: 10, paddingVertical: 9 },
  leaderIcon: { width: 30, height: 30, borderRadius: radiusScale.sm, alignItems: 'center', justifyContent: 'center' },
  leaderLabel: { fontSize: typeScale.micro.fontSize, fontWeight: '700', color: DS.textMuted },
  leaderName: { fontSize: typeScale.callout.fontSize, fontWeight: '800', color: DS.textPrimary },
  tied: { fontSize: typeScale.caption.fontSize, fontWeight: '600', color: DS.textMuted },
  leaderValue: { fontSize: typeScale.headline.fontSize, fontWeight: '900', marginRight: 2 },
});

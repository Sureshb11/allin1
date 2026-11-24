import { useTheme, useThemedStyles } from "../theme/ThemeContext"; // FindCricketersScreen — browse players across sports with search + role filter.
// Sport tabs (Cricket / Football / Badminton) drive a sport-scoped query to
// legendsApi.getPlayers({ sport }); role chips + title adapt per sport.
// Opened from the search screen's "Find cricketers" shortcut (defaults to cricket).

import { useState, useMemo, useEffect, useLayoutEffect } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  StatusBar, ScrollView, RefreshControl } from
'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import legendsApi from '../services/LegendsApi';
import { getFind, FIND_CONFIG } from '../sports/find';
import { getSelectedSport } from '../utils/selectedSport';











import ScreenHeader from '../components/ScreenHeader';
import EmptyState from '../components/EmptyState';
import { Avatar, Button, Chip, SearchBar, Skeleton } from '../components/ui';
import { radius, space, type } from '../theme/tokens';
// Per-sport title + role buckets (used for the filter chips).

// Short labels for the role chip on each row. One neutral chip style: the old
// per-role pastels were tuned for the dark theme and washed out in light.
const ROLE_SHORT = {
  Batter: 'BAT', Bowler: 'BOWL', 'All-rounder': 'ALL', Wicketkeeper: 'WK',
  Striker: 'ST', Midfielder: 'MID', Defender: 'DEF', Goalkeeper: 'GK',
  Singles: 'SGL', Doubles: 'DBL',
};

// Map a backend role string to one of the sport's filter buckets.
const roleBucket = (role = '', sport) => {
  const r = role.toLowerCase();
  if (sport === 'cricket') {
    if (r.includes('keep') || r.includes('wicket')) return 'Wicketkeeper';
    if (r.includes('all')) return 'All-rounder';
    if (r.includes('bowl')) return 'Bowler';
    if (r.includes('bat')) return 'Batter';
    // Unknown, or the field's old default "Player": no role. Everyone used to
    // fall through to Batter, so the Batter chip listed the whole database.
    return null;
  }
  const match = (FIND_CONFIG[sport]?.roles || []).find((x) => x.toLowerCase() === r);
  return match || null;
};

// Map a backend Player → the shape this screen renders.
const mapPlayer = (p, i, sport) => {
  if (!p?.name) return null;
  const s = p.stats || {};
  return {
    id: p.id || String(i),
    name: p.name,
    role: roleBucket(p.role, sport),
    team: p.team?.name || 'Free agent',
    city: p.user?.city || p.team?.city || '',
    avatarUrl: p.user?.avatarUrl || p.avatarUrl || null,
    style: s.style || '',
    matches: s.matches || 0,
    // No "verified" tick: it was awarded for playing 120+ matches, which
    // verifies nothing about who the player is.
  };
};

export default function FindPlayersScreen({ navigation, route }) {const DS = useTheme().colors;const s = useThemedStyles(makeS);

  useLayoutEffect(() => {
    navigation.setOptions({
      // headerShown:false — this screen draws its OWN header bar (back control
      // and title) below. Asking for the navigator's as well stacked a second
      // bar above it, in the light system styling every screen in this stack
      // opts out of.
      headerShown: false,
    });
  }, [navigation]);
  const [sport, setSport] = useState(route?.params?.sport || getSelectedSport().sport?.id);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [players, setPlayers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const cfg = getFind(sport);
  // The same role names the rows are bucketed into. These came from Scout's
  // list ("Wicket-keeper"), which never equals the bucket ("Wicketkeeper"), so
  // that chip could not match anyone.
  const FILTERS = ['All', ...(cfg?.roles || [])];

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setFilter('All');
    legendsApi.getPlayers({ sport }).then((res) => {
      if (!alive) return;
      setLoadError(!res?.success);
      if (res?.success) setPlayers((res.data || []).map((p, i) => mapPlayer(p, i, sport)).filter(Boolean));
      setLoading(false);
    });
    return () => {alive = false;};
  }, [sport]);

  // Pull-to-refresh: refetch in place, keeping the current filter and search
  // (the effect above resets the filter, which is right on a sport change only).
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = async () => {
    setRefreshing(true);
    try {
      const res = await legendsApi.getPlayers({ sport });
      // A failed refresh used to empty the list; keep what's on screen.
      setLoadError(!res?.success);
      if (res?.success) setPlayers((res.data || []).map((p, i) => mapPlayer(p, i, sport)).filter(Boolean));
    } finally {
      setRefreshing(false);
    }
  };

  const data = useMemo(() => {
    const q = query.trim().toLowerCase();
    return players.filter((c) => {
      const roleOk = filter === 'All' || c.role === filter;
      const textOk = !q ||
      c.name.toLowerCase().includes(q) ||
      c.team.toLowerCase().includes(q) ||
      c.city.toLowerCase().includes(q);
      return roleOk && textOk;
    });
  }, [players, query, filter]);

  const renderItem = ({ item }) => {
    const where = [item.team, item.city].filter(Boolean).join(' · ');
    const short = item.role ? (ROLE_SHORT[item.role] || item.role) : null;
    return (
      <TouchableOpacity
        style={s.row}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={[item.name, item.role, where, `${item.matches} ${item.matches === 1 ? 'match' : 'matches'}`].filter(Boolean).join(', ')}
        onPress={() => navigation.navigate('PlayerProfile', {
          playerId: item.id,
          // The card's own shape, not the profile's: `team` here is a display
          // string that reads "Free agent" when there is no team, which would
          // print as a team name in the profile hero.
          player: { id: item.id, name: item.name, role: item.role, sport,
                    team: item.team === 'Free agent' ? '' : item.team },
        })}>
        <Avatar name={item.name} uri={item.avatarUrl} size={46} />
        <View style={{ flex: 1, marginLeft: space.md }}>
          <Text style={s.name} numberOfLines={2}>{item.name}</Text>
          {!!where && <Text style={s.meta} numberOfLines={1}>{where}</Text>}
          {!!item.style && <Text style={s.style} numberOfLines={1}>{item.style}</Text>}
        </View>
        <View style={s.right}>
          {!!short && (
            <View style={s.roleChip}>
              <Text style={s.roleTxt} allowFontScaling={false}>{short}</Text>
            </View>
          )}
          <Text style={s.matches}>{item.matches} <Text style={s.matchesUnit}>{item.matches === 1 ? 'match' : 'matches'}</Text></Text>
        </View>
      </TouchableOpacity>);

  };

  if (!sport) {
    return (
      <View style={[s.container, { justifyContent: 'center', alignItems: 'center', padding: 20 }]}>
        <StatusBar barStyle={DS.mode === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={DS.bg} />
        <ScreenHeader title={cfg?.title || 'Find Players'} />
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <Icon name="account-search-outline" size={48} color={DS.textMuted} style={{ marginBottom: 16 }} />
          <Text style={{ color: DS.textPrimary, fontSize: type.body.fontSize, textAlign: 'center', marginBottom: space.xl }}>
            Pick your sport first, so we know which players to show.
          </Text>
          <Button label="Choose a sport" onPress={() => navigation.navigate('MySports')} />
        </View>
      </View>
    );
  }

  return (
    <View style={s.container}>
      <StatusBar barStyle={DS.mode === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={DS.bg} />

      {/* header */}
      <ScreenHeader title={cfg?.title || 'Find Players'} />

      

      {/* search */}
      <View style={s.searchWrap}>
        <SearchBar value={query} onChangeText={setQuery} placeholder="Search by name, team or city" />
      </View>

      {/* role filter chips */}
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
          {FILTERS.map((f) => {
            const active = f === filter;
            return (
              <Chip key={f} label={f} selected={active} onPress={() => setFilter(f)} />);

          })}
        </ScrollView>
      </View>

      {/* count */}
      <Text style={s.count}>{data.length} {sport === 'cricket' ? 'cricketer' : 'player'}{data.length === 1 ? '' : 's'}</Text>

      {/* list */}
      {loading ?
      <Skeleton.List rows={8} avatar={44} /> :

      <FlatList keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        data={data}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}
        keyExtractor={(it) => it.id}
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 24 }}
        ListEmptyComponent={loadError ?
        <EmptyState icon="cloud-off-outline" title="Couldn't load players" subtitle="Check your connection and try again."
          action={{ label: 'Try again', icon: 'refresh', onPress: onRefresh }} /> :
        <EmptyState icon="account-search-outline" title="No players found" subtitle="Try a different name or filter" />
        } />

      }
    </View>);

}

const makeS = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  searchWrap: { paddingHorizontal: space.lg, paddingTop: space.sm },
  chips: { paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm },
  count: { color: DS.textMuted, fontSize: type.caption.fontSize, fontWeight: '700', letterSpacing: 0.5, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 64, paddingVertical: space.md, paddingHorizontal: space.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: DS.line },
  name: { color: DS.textPrimary, fontSize: type.subhead.fontSize, fontWeight: '700' },
  meta: { color: DS.textVariant, fontSize: type.footnote.fontSize, marginTop: space.xxs },
  style: { color: DS.textMuted, fontSize: type.caption.fontSize, marginTop: space.xxs },
  right: { alignItems: 'flex-end', gap: space.sm, marginLeft: space.sm },
  roleChip: { paddingHorizontal: space.sm, paddingVertical: space.xxs, borderRadius: radius.sm, borderWidth: 1, borderColor: DS.borderAccent, backgroundColor: DS.tintAccent },
  roleTxt: { fontSize: type.micro.fontSize, fontWeight: '800', letterSpacing: 0.5, color: DS.lime },
  matches: { color: DS.textPrimary, fontSize: type.footnote.fontSize, fontWeight: '800', fontVariant: ['tabular-nums'] },
  matchesUnit: { color: DS.textMuted, fontSize: type.micro.fontSize, fontWeight: '600' },
});

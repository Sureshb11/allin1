// Feed polls — the card body a poll post draws, and the options editor the
// composer uses to write one.
//
// The card votes for itself rather than through the list that holds it: the
// feed and the Posts list (profile, saved) both render <PostCard>, and a poll
// that needed each of them to carry vote state would work in one and silently
// not in the other. The server's tally is the truth; the optimistic update just
// makes the tap feel instant and is replaced by it.
//
// Results show before you vote, same as chat polls: in a local cricket circle,
// "who's answered" is half the point of asking.
import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Switch } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import legendsApi from '../services/LegendsApi';
import { showToast } from './Toast';
import { haptic } from '../utils/haptics';
import { fmtNumber } from '../utils/format';
import { type as typeScale, radius as radiusScale } from '../theme/tokens';

export const MAX_POLL_OPTIONS = 6;

const empty = (n) => ({ votes: Array(n).fill(0), myVotes: [], voters: 0 });

/** The tally after toggling `i`, as the server will compute it. */
function optimistic(t, i, multi) {
  const votes = [...t.votes];
  const had = t.myVotes.includes(i);
  let myVotes;
  if (had) { votes[i] = Math.max(0, votes[i] - 1); myVotes = t.myVotes.filter((x) => x !== i); }
  else if (multi) { votes[i] += 1; myVotes = [...t.myVotes, i]; }
  else {
    for (const x of t.myVotes) votes[x] = Math.max(0, votes[x] - 1);
    votes[i] += 1; myVotes = [i];
  }
  const was = t.myVotes.length > 0, is = myVotes.length > 0;
  return { votes, myVotes, voters: Math.max(0, t.voters + (is && !was ? 1 : !is && was ? -1 : 0)) };
}

export function FeedPoll({ post }) {
  const DS = useTheme().colors;
  const s = useThemedStyles(makeStyles);
  const options = post.poll?.options || [];
  const multi = !!post.poll?.multi;
  const [tally, setTally] = useState(post.tally || empty(options.length));
  const [busy, setBusy] = useState(false);
  // A refetch of the list brings a fresher tally; take it.
  useEffect(() => { if (post.tally) setTally(post.tally); }, [post.tally]);

  const total = tally.votes.reduce((a, b) => a + b, 0);
  const leader = Math.max(0, ...tally.votes);

  const vote = async (i) => {
    if (busy) return;
    haptic.tick();
    const before = tally;
    setTally(optimistic(tally, i, multi));
    setBusy(true);
    const res = await legendsApi.votePostPoll(post.id, i);
    setBusy(false);
    if (res.success && res.tally) setTally(res.tally);
    else {
      setTally(before);
      showToast(res.error || 'Your vote didn’t go through.', 'error');
    }
  };

  return (
    <View style={s.wrap}>
      <View style={s.kickerRow}>
        <Icon name="poll" size={14} color={DS.lime} />
        <Text style={s.kicker}>{multi ? 'POLL · PICK ANY' : 'POLL · PICK ONE'}</Text>
      </View>
      <Text style={s.question}>{post.caption}</Text>

      {options.map((opt, i) => {
        const count = tally.votes[i] || 0;
        const picked = tally.myVotes.includes(i);
        // Share of the votes cast. "N votes" underneath carries the turnout.
        const pct = total ? Math.round((count / total) * 100) : 0;
        return (
          <TouchableOpacity key={i} activeOpacity={0.8} onPress={() => vote(i)}
            accessibilityRole={multi ? 'checkbox' : 'radio'} accessibilityState={{ checked: picked }}
            accessibilityLabel={`${opt}, ${pct} percent`}
            style={[s.opt, picked && s.optOn]}>
            <View style={[s.fill, { width: `${pct}%` }, count === leader && count > 0 && s.fillLead]} />
            <View style={s.optRow}>
              <Icon
                name={picked ? (multi ? 'checkbox-marked' : 'check-circle') : (multi ? 'checkbox-blank-outline' : 'circle-outline')}
                size={18} color={picked ? DS.lime : DS.textMuted} />
              <Text style={[s.optTxt, picked && s.optTxtOn]} numberOfLines={2}>{opt}</Text>
              <Text style={[s.pct, picked && s.optTxtOn]}>{pct}%</Text>
            </View>
          </TouchableOpacity>
        );
      })}

      <Text style={s.foot}>
        {tally.voters === 0 ? 'No votes yet — be the first'
          : `${fmtNumber(tally.voters)} ${tally.voters === 1 ? 'vote' : 'votes'}${tally.myVotes.length ? ' · tap again to take yours back' : ''}`}
      </Text>
    </View>
  );
}

/** Composer: the answers, add/remove, and "allow several". */
export function PollOptionsEditor({ options, setOptions, multi, setMulti, disabled }) {
  const DS = useTheme().colors;
  const s = useThemedStyles(makeStyles);
  const setAt = (i, v) => setOptions(options.map((o, j) => (j === i ? v : o)));
  const removeAt = (i) => setOptions(options.filter((_, j) => j !== i));
  return (
    <View style={{ gap: 8, marginTop: 4 }}>
      {options.map((o, i) => (
        <View key={i} style={s.editRow}>
          <TextInput
            style={s.editInput}
            value={o}
            onChangeText={(v) => setAt(i, v)}
            placeholder={`Option ${i + 1}`}
            placeholderTextColor={DS.textMuted}
            maxLength={60}
            editable={!disabled}
            returnKeyType="next" />
          {options.length > 2 && (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove option ${i + 1}`} hitSlop={8} onPress={() => removeAt(i)} disabled={disabled}>
              <Icon name="close-circle" size={20} color={DS.textMuted} />
            </TouchableOpacity>
          )}
        </View>
      ))}
      {options.length < MAX_POLL_OPTIONS && (
        <TouchableOpacity accessibilityRole="button" style={s.addBtn} onPress={() => setOptions([...options, ''])} disabled={disabled}>
          <Icon name="plus" size={18} color={DS.lime} />
          <Text style={s.addTxt}>Add option</Text>
        </TouchableOpacity>
      )}
      <View style={s.multiRow}>
        <Text style={s.multiTxt}>Let people pick more than one</Text>
        <Switch value={multi} onValueChange={setMulti} disabled={disabled}
          trackColor={{ true: DS.lime, false: DS.surfaceHigh }} thumbColor={DS.white} />
      </View>
    </View>
  );
}

/** Answers that will actually be sent: trimmed, blank ones dropped, de-duplicated. */
export const pollAnswers = (options) => [...new Set(options.map((o) => o.trim()).filter(Boolean))];

const makeStyles = (DS) => StyleSheet.create({
  wrap: { marginHorizontal: 14, marginBottom: 6, padding: 14, borderRadius: radiusScale.lg, backgroundColor: DS.surface, borderWidth: 1, borderColor: DS.border, gap: 8 },
  kickerRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  kicker: { fontSize: typeScale.micro.fontSize, fontWeight: '800', letterSpacing: 1, color: DS.lime },
  question: { fontSize: typeScale.headline.fontSize, fontWeight: '800', color: DS.textPrimary, lineHeight: 24, marginBottom: 2 },
  opt: { borderRadius: radiusScale.md, borderWidth: 1, borderColor: DS.border, overflow: 'hidden', backgroundColor: DS.surfaceHigh },
  optOn: { borderColor: DS.lime },
  fill: { position: 'absolute', top: 0, bottom: 0, left: 0, backgroundColor: DS.lime + '22' },
  fillLead: { backgroundColor: DS.lime + '3d' },
  optRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 11 },
  optTxt: { flex: 1, fontSize: typeScale.subhead.fontSize, fontWeight: '600', color: DS.textPrimary },
  optTxtOn: { color: DS.lime, fontWeight: '800' },
  pct: { fontSize: typeScale.callout.fontSize, fontWeight: '700', color: DS.textMuted },
  foot: { fontSize: typeScale.caption.fontSize, color: DS.textMuted, marginTop: 2 },
  editRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: DS.border, borderRadius: radiusScale.md, paddingHorizontal: 12, backgroundColor: DS.surface },
  editInput: { flex: 1, color: DS.textPrimary, fontSize: typeScale.subhead.fontSize, paddingVertical: 10 },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 },
  addTxt: { color: DS.lime, fontWeight: '700', fontSize: typeScale.callout.fontSize },
  multiRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 4 },
  multiTxt: { color: DS.textPrimary, fontSize: typeScale.callout.fontSize, fontWeight: '600' },
});

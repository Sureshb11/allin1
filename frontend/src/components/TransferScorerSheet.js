// TransferScorerSheet — hand scoring of a match to another registered squad
// member, from a match CARD (Cricket tab, Home, My Matches).
//
// The Scoring screen has always had this in its settings; the "Transfer" button
// on the live match card had no handler at all, so tapping it did nothing. This
// is the same flow (GET /matches/:id/scorer → pick → confirm → PUT), drawn as a
// sheet the card owns:
//
//   const t = useTransferScorer(() => setTransferred(true));
//   <Button onPress={() => t.open(match.id)} />
//   {t.sheet}
import React, { useState, useCallback } from 'react';
import { View, Text, Modal, Pressable, TouchableOpacity, ScrollView, ActivityIndicator, Alert, StyleSheet } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import legendsApi from '../services/LegendsApi';
import { showToast } from './Toast';
import { type as typeScale, radius as radiusScale, fixed } from '../theme/tokens';

export function useTransferScorer(onTransferred) {
  const DS = useTheme().colors;
  const s = useThemedStyles(makeStyles);
  const [matchId, setMatchId] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [busy, setBusy] = useState(false);   // loading candidates, or the PUT

  const close = useCallback(() => { if (!busy) setMatchId(null); }, [busy]);

  const open = useCallback(async (id) => {
    if (!id || busy) return;
    setBusy(true);
    const res = await legendsApi.getScorerInfo(id);
    setBusy(false);
    if (!res.success) { showToast(res.error || 'Could not load the squad', 'error'); return; }
    if (res.isScorer === false) {
      showToast(res.scorerName ? `${res.scorerName} is scoring this match` : 'Only the current scorer can transfer it', 'info');
      return;
    }
    if (!res.candidates.length) {
      showToast('Only players linked to an app account can score. Add them to this match’s squad first.', 'info', 4000, { title: 'No one to transfer to' });
      return;
    }
    setCandidates(res.candidates);
    setMatchId(id);
  }, [busy]);

  const pick = (cand) => {
    Alert.alert('Transfer scoring?', `Hand scoring of this match to ${cand.name}? You will no longer be able to score it.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Transfer', style: 'destructive', onPress: async () => {
        setBusy(true);
        const r = await legendsApi.transferScorer(matchId, cand.userId);
        setBusy(false);
        if (!r.success) { showToast(r.error || 'Transfer failed — please try again', 'error'); return; }
        setMatchId(null);
        showToast(`${cand.name} is now scoring this match`, 'success');
        onTransferred?.(cand);
      } },
    ]);
  };

  const sheet = (
    <Modal visible={!!matchId} transparent animationType="slide" onRequestClose={close}>
      <Pressable accessible={false} style={s.overlay} onPress={close} accessibilityLabel="Close">
        {/* Inner Pressable swallows taps so touching the sheet doesn't close it. */}
        <Pressable accessible={false} style={s.sheet} onPress={() => {}}>
          <View style={s.handle} />
          <Text style={s.title}>Transfer scorer</Text>
          <Text style={s.sub}>They'll be able to resume and score from their My Matches.</Text>
          <ScrollView style={{ maxHeight: 320 }}>
            {candidates.map((cand) => (
              <TouchableOpacity key={cand.userId} style={s.row} disabled={busy}
                onPress={() => pick(cand)} accessibilityRole="button" accessibilityLabel={`Transfer to ${cand.name}`}>
                <View style={s.avatar}>
                  <Text style={s.initial}>{(cand.name || '?').charAt(0).toUpperCase()}</Text>
                </View>
                <Text numberOfLines={1} style={s.name}>{cand.name}</Text>
                {busy ? <ActivityIndicator size="small" color={DS.lime} /> : <Icon name="account-switch" size={18} color={DS.lime} />}
              </TouchableOpacity>
            ))}
          </ScrollView>
          <TouchableOpacity style={s.cancel} onPress={close} disabled={busy} accessibilityRole="button">
            <Text style={s.cancelText}>Cancel</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );

  return { open, sheet, busy };
}

const makeStyles = (DS) => StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: fixed.blackA(0.55) },
  sheet: {
    backgroundColor: DS.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 20, paddingTop: 10, paddingBottom: 34,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: radiusScale.full, backgroundColor: DS.faint, marginBottom: 14 },
  title: { fontSize: typeScale.title3.fontSize, fontWeight: '800', color: DS.textPrimary, letterSpacing: -0.2 },
  sub: { fontSize: typeScale.footnote.fontSize, color: DS.textMuted, marginTop: 4, marginBottom: 14 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52,
    paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: DS.faint,
  },
  avatar: { width: 36, height: 36, borderRadius: radiusScale.full, alignItems: 'center', justifyContent: 'center', backgroundColor: DS.tintAccent },
  initial: { fontSize: typeScale.subhead.fontSize, fontWeight: '800', color: DS.lime },
  name: { flex: 1, fontSize: typeScale.subhead.fontSize, fontWeight: '700', color: DS.textPrimary },
  cancel: { marginTop: 16, height: 48, borderRadius: radiusScale.lg, alignItems: 'center', justifyContent: 'center', backgroundColor: DS.surfaceHigh },
  cancelText: { fontSize: typeScale.subhead.fontSize, fontWeight: '700', color: DS.textPrimary },
});

export default useTransferScorer;

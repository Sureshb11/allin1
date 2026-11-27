// "Live stream" sheet for the scorer — bring-your-own streaming.
//
// The broadcaster streams with their own app/encoder to their own channel. This
// sheet does two things: saves the stream's link on the match (spectators get
// "Watch live" in the app and on the shared match page), and hands over the
// score-overlay link to add as a browser source, so the live score is burned
// into the video itself.
import React, { useEffect, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, Share,
  KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator,
} from 'react-native';
import { SheetModal } from './SheetModal';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useNavigation } from '@react-navigation/native';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { showToast } from './Toast';
import legendsApi from '../services/LegendsApi';
import { overlayLink, streamKind, STREAM_ICON, STREAM_NAME } from '../utils/streamLinks';
import { type as typeScale, radius as radiusScale, fixed } from '../theme/tokens';

export default function StreamSheet({ visible, matchId, onClose, onSaved }) {
  const DS = useTheme().colors;
  const s = useThemedStyles(makeStyles);
  const navigation = useNavigation();
  const [url, setUrl] = useState('');
  const [saved, setSaved] = useState(null);     // the link on the match now
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible || !matchId) return;
    let alive = true;
    setLoading(true);
    legendsApi.getLiveSummary(matchId).then((r) => {
      if (!alive) return;
      const current = r.success ? r.data?.stream?.url || null : null;
      setSaved(current); setUrl(current || ''); setLoading(false);
    });
    return () => { alive = false; };
  }, [visible, matchId]);

  const save = async (next) => {
    setBusy(true);
    const r = await legendsApi.setMatchStream(matchId, next);
    setBusy(false);
    if (!r.success) { showToast(r.error || 'Couldn’t save the link', 'error'); return; }
    setSaved(r.data.streamUrl); setUrl(r.data.streamUrl || '');
    onSaved?.(r.data.streamUrl);
    showToast(r.data.streamUrl ? 'Spectators can now watch live.' : 'Stream link removed.', 'success');
  };

  const overlay = overlayLink(matchId);
  const shareOverlay = () => Share.share({
    message: `Score overlay for the stream — add it in OBS as a Browser source (1920×1080):\n${overlay}`,
  }).catch(() => {});

  const kind = saved ? streamKind(saved) : null;
  const dirty = url.trim() !== (saved || '');

  return (
    <SheetModal scroll={false} visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.overlay}>
          <View style={s.sheet}>
            <View style={s.handle} />
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Text style={s.title}>Live stream</Text>
              <Text style={s.sub}>
                Stream from YouTube, Facebook or OBS as you normally do. Paste the link here and anyone following the match can watch it.
              </Text>

              {/* The phone itself as camera + encoder, score burned in. */}
              <TouchableOpacity style={s.goLive} accessibilityRole="button"
                onPress={() => { onClose?.(); navigation.navigate('GoLive', { matchId }); }}>
                <View style={s.goLiveIcon}><Icon name="video-wireless-outline" size={22} color={fixed.white} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.goLiveTitle}>Go live from this phone</Text>
                  <Text style={s.goLiveSub}>One tap — fans watch in the app, with the score on the video</Text>
                </View>
                <Icon name="chevron-right" size={22} color={DS.textMuted} />
              </TouchableOpacity>

              <Text style={s.label}>Stream link</Text>
              {loading ? <ActivityIndicator color={DS.lime} style={{ marginVertical: 14 }} /> : (
                <TextInput style={s.input} value={url} onChangeText={setUrl} editable={!busy}
                  placeholder="https://youtube.com/live/…" placeholderTextColor={DS.textMuted}
                  autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="done"
                  onSubmitEditing={() => dirty && url.trim() && save(url.trim())} />
              )}
              {!!saved && !dirty && (
                <View style={s.savedRow}>
                  <Icon name={STREAM_ICON[kind]} size={15} color={DS.lime} />
                  <Text style={s.savedText}>Live on {STREAM_NAME[kind]} — shown as “Watch live”</Text>
                </View>
              )}

              <View style={s.row}>
                {!!saved && (
                  <TouchableOpacity style={s.ghostBtn} onPress={() => save(null)} disabled={busy} accessibilityRole="button">
                    <Text style={s.ghostText}>Remove</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={[s.primaryBtn, (!dirty || !url.trim() || busy) && { opacity: 0.5 }]}
                  onPress={() => save(url.trim())} disabled={!dirty || !url.trim() || busy} accessibilityRole="button">
                  <Text style={s.primaryText}>{busy ? 'Saving…' : saved ? 'Update link' : 'Save link'}</Text>
                </TouchableOpacity>
              </View>

              <View style={s.card}>
                <View style={s.cardHead}>
                  <Icon name="monitor-screenshot" size={18} color={DS.textPrimary} />
                  <Text style={s.cardTitle}>Score on the video</Text>
                </View>
                <Text style={s.cardText}>
                  Streaming with OBS, Streamlabs, vMix or Prism? Add this link as a <Text style={s.b}>Browser source</Text> (1920×1080)
                  and the live score appears on the stream, updating with every ball you score.
                </Text>
                <Text style={s.link} selectable numberOfLines={2}>{overlay}</Text>
                <TouchableOpacity style={s.shareBtn} onPress={shareOverlay} accessibilityRole="button">
                  <Icon name="share-variant" size={16} color={DS.textPrimary} />
                  <Text style={s.shareText}>Send overlay link</Text>
                </TouchableOpacity>
                <Text style={s.hint}>Streaming straight from the YouTube or Facebook app? Those can’t add overlays — use “Go live from this phone” above instead.</Text>
              </View>

              <TouchableOpacity accessibilityRole="button" style={s.close} onPress={onClose}>
                <Text style={s.closeText}>Done</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SheetModal>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: fixed.blackA(0.55) },
  sheet: { backgroundColor: DS.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 34, maxHeight: '90%' },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: radiusScale.full, backgroundColor: DS.border, marginBottom: 14 },
  title: { fontSize: typeScale.title3.fontSize, fontWeight: '800', color: DS.textPrimary },
  goLive: {
    flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16, padding: 14, borderRadius: radiusScale.lg,
    backgroundColor: DS.surfaceHigh, borderWidth: 1, borderColor: DS.border,
  },
  goLiveIcon: { width: 42, height: 42, borderRadius: radiusScale.full, alignItems: 'center', justifyContent: 'center', backgroundColor: DS.live },
  goLiveTitle: { fontSize: typeScale.subhead.fontSize, fontWeight: '800', color: DS.textPrimary },
  goLiveSub: { fontSize: typeScale.caption.fontSize, color: DS.textSecondary, marginTop: 2 },
  sub: { fontSize: typeScale.footnote.fontSize, color: DS.textSecondary, marginTop: 6, lineHeight: 18 },
  label: { fontSize: typeScale.caption.fontSize, fontWeight: '800', color: DS.textPrimary, letterSpacing: 0.3, marginTop: 18 },
  input: {
    marginTop: 6, borderWidth: 1, borderColor: DS.border, borderRadius: radiusScale.md, paddingHorizontal: 14, paddingVertical: 12,
    fontSize: typeScale.subhead.fontSize, color: DS.textPrimary, backgroundColor: DS.surfaceHigh,
  },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  savedText: { fontSize: typeScale.caption.fontSize, fontWeight: '700', color: DS.lime },
  row: { flexDirection: 'row', gap: 10, marginTop: 14 },
  primaryBtn: { flex: 1, backgroundColor: DS.lime, borderRadius: radiusScale.md, paddingVertical: 13, alignItems: 'center' },
  primaryText: { fontSize: typeScale.subhead.fontSize, fontWeight: '800', color: DS.onLime },
  ghostBtn: { paddingHorizontal: 18, borderRadius: radiusScale.md, borderWidth: 1, borderColor: DS.border, justifyContent: 'center' },
  ghostText: { fontSize: typeScale.callout.fontSize, fontWeight: '800', color: DS.coral },
  card: { marginTop: 20, padding: 14, borderRadius: radiusScale.lg, borderWidth: 1, borderColor: DS.border, backgroundColor: DS.surfaceHigh },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: typeScale.subhead.fontSize, fontWeight: '800', color: DS.textPrimary },
  cardText: { fontSize: typeScale.footnote.fontSize, color: DS.textSecondary, marginTop: 6, lineHeight: 18 },
  b: { fontWeight: '800', color: DS.textPrimary },
  link: { fontSize: typeScale.footnote.fontSize, fontWeight: '700', color: DS.lime, marginTop: 10 },
  shareBtn: {
    flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', marginTop: 12, paddingVertical: 11,
    borderRadius: radiusScale.md, borderWidth: 1, borderColor: DS.border, backgroundColor: DS.surface,
  },
  shareText: { fontSize: typeScale.callout.fontSize, fontWeight: '800', color: DS.textPrimary },
  hint: { fontSize: typeScale.caption.fontSize, color: DS.textMuted, marginTop: 10, lineHeight: 17 },
  close: { alignItems: 'center', paddingVertical: 14, marginTop: 6 },
  closeText: { fontSize: typeScale.subhead.fontSize, fontWeight: '800', color: DS.textSecondary },
});

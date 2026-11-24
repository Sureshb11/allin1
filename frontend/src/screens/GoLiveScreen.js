// Go live from this phone — the phone is the camera AND the encoder.
//
// The scorer (or anyone they hand a second phone to) points it at the pitch
// and presses GO LIVE — nothing to copy or paste. The server creates a stream
// on our video service (Cloudflare Stream, backend routes/liveStream.js), the
// phone pushes RTMPS to it with the live score burned in, and spectators watch
// inside the app (WATCH → LiveVideoModal) and on the shared match page.
// Free with limits: streams stop after 5 hours, 8 streamed matches a month.
//
// Streaming to the scorer's own YouTube / Facebook is still there, behind
// "Stream to your own channel instead", for clubs that want it on their page.
//
// Signature screen: full-bleed camera, so it draws its own back control rather
// than the stack header. The stream key never leaves the phone.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, StatusBar, ScrollView, Alert,
  KeyboardAvoidingView, Platform, PermissionsAndroid, Switch, ActivityIndicator, Linking, BackHandler,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { captureRef } from 'react-native-view-shot';
import legendsApi from '../services/LegendsApi';
import { showToast } from '../components/Toast';
import ScreenHeader from '../components/ScreenHeader';
import EmptyState from '../components/EmptyState';
import ScoreBarOverlay, { BAR_WIDTH, BAR_HEIGHT } from '../components/ScoreBarOverlay';
import LiveStreamer, { LiveCameraView, available, onStreamEvent } from '../native/LiveStreamer';
import { STREAM_TARGETS, TARGET_ORDER, resolveTarget, fmtOnAir } from '../utils/streamTargets';
import { activateKeepAwake, deactivateKeepAwake } from '../utils/keepAwake';
import { streamKind } from '../utils/streamLinks';

const SUMMARY_POLL_MS = 5000;
const LIME = '#abd600';
const RED = '#ff4d4d';
const YT_HELP = 'https://support.google.com/youtube/answer/2474026';

// Only what the bar draws — a change anywhere else must not re-capture.
const barSig = (s) => {
  const l = s?.live;
  if (!l) return 'none';
  const p = (x) => (x ? `${x.id}:${x.runs}:${x.balls}` : '-');
  return [l.runs, l.wickets, l.overs, l.target, l.required, l.ballsRemaining, p(l.striker), p(l.nonStriker),
    l.bowler ? `${l.bowler.id}:${l.bowler.overs}:${l.bowler.runs}:${l.bowler.wickets}` : '-',
    (l.thisOver || []).map((b) => `${b.runs}${b.extraType || ''}${b.extras}${b.isWicket ? 'W' : ''}`).join(',')].join('|');
};

async function askPermissions() {
  if (Platform.OS !== 'android') return true;   // iOS asks when the camera view starts
  const res = await PermissionsAndroid.requestMultiple([
    PermissionsAndroid.PERMISSIONS.CAMERA,
    PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
  ]);
  return Object.values(res).every((v) => v === PermissionsAndroid.RESULTS.GRANTED);
}

export default function GoLiveScreen({ navigation, route }) {
  const matchId = route?.params?.matchId;
  const insets = useSafeAreaInsets();
  const [permitted, setPermitted] = useState(Platform.OS !== 'android');
  const [mode, setMode] = useState('local');       // local = our video service; own = their channel
  const [allowance, setAllowance] = useState(null);  // { streamsLeft, monthlyLimit } after a start
  const [stopAt, setStopAt] = useState(null);        // the 5-hour limit, as a clock time
  const [targetId, setTargetId] = useState('youtube');
  const [customUrl, setCustomUrl] = useState('');
  const [key, setKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [rememberKey, setRememberKey] = useState(true);
  const [watchUrl, setWatchUrl] = useState('');
  const [phase, setPhase] = useState('setup');   // setup | connecting | live | reconnecting
  const [startedAt, setStartedAt] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [bitrate, setBitrate] = useState(null);
  const [muted, setMuted] = useState(false);
  const [summary, setSummary] = useState(null);
  const barRef = useRef(null);
  const lastSig = useRef(null);
  const onAir = phase === 'live' || phase === 'reconnecting' || phase === 'connecting';
  const target = STREAM_TARGETS[targetId];

  useEffect(() => { askPermissions().then(setPermitted); }, []);

  // The saved key for this platform (the phone's Keychain), if any.
  useEffect(() => {
    let alive = true;
    LiveStreamer.loadKey(targetId).then((k) => { if (alive) setKey(k || ''); }).catch(() => {});
    return () => { alive = false; };
  }, [targetId]);

  // Score: poll the same summary the OBS overlay uses; re-draw the bar only
  // when something on it changed.
  useEffect(() => {
    if (!matchId) return undefined;
    let alive = true;
    const tick = async () => {
      const r = await legendsApi.getLiveSummary(matchId);
      if (!alive || !r.success) return;
      setSummary(r.data);
      // Pre-fill only someone's own channel link — never our player URL.
      const link = r.data?.stream?.url;
      if (link && streamKind(link) !== 'local') setWatchUrl((w) => w || link);
    };
    tick();
    const t = setInterval(tick, SUMMARY_POLL_MS);
    return () => { alive = false; clearInterval(t); };
  }, [matchId]);

  useEffect(() => {
    if (!summary || !available) return;
    const sig = barSig(summary);
    if (sig === lastSig.current) return;
    // Let the bar lay out with the new numbers before it is photographed.
    const t = setTimeout(async () => {
      try {
        const png = await captureRef(barRef, { format: 'png', result: 'base64', width: 1280, height: Math.round(1280 * BAR_HEIGHT / BAR_WIDTH) });
        await LiveStreamer.setOverlay(png);
        lastSig.current = sig;
      } catch (e) { /* next poll tries again */ }
    }, 120);
    return () => clearTimeout(t);
  }, [summary]);

  useEffect(() => onStreamEvent((e) => {
    switch (e?.type) {
      case 'connecting': setPhase('connecting'); break;
      case 'live': setPhase('live'); setStartedAt((s) => s || Date.now()); break;
      case 'reconnecting': setPhase('reconnecting'); break;
      case 'bitrate': setBitrate(e.bitrate || null); break;
      case 'failed':
        setPhase('setup'); setStartedAt(null); setBitrate(null); setStopAt(null);
        if (modeRef.current === 'local') legendsApi.endLiveStream(matchId);
        showToast(e.message || 'The stream couldn’t connect. Check the stream key and your signal.', 'error', 4200);
        break;
      case 'stopped': setPhase('setup'); setStartedAt(null); setBitrate(null); break;
      default: break;
    }
  }), []);

  // On-air clock.
  useEffect(() => {
    if (!startedAt) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [startedAt]);

  // Screen stays on while this screen is up; the stream stops when it goes.
  useFocusEffect(useCallback(() => {
    activateKeepAwake();
    return () => deactivateKeepAwake();
  }, []));
  // Our stream is closed on the server too, so its minutes are logged and its
  // key stops working. Leaving the screen ends it the same way.
  const modeRef = useRef(mode);
  useEffect(() => { modeRef.current = mode; }, [mode]);
  const endStream = useCallback(async () => {
    await LiveStreamer.stop();
    setPhase('setup'); setStartedAt(null); setStopAt(null);
    if (modeRef.current === 'local') legendsApi.endLiveStream(matchId);
  }, [matchId]);
  const wasOnAir = useRef(false);
  useEffect(() => { wasOnAir.current = phase !== 'setup'; }, [phase]);
  useEffect(() => () => {
    LiveStreamer.stop();
    if (wasOnAir.current && modeRef.current === 'local') legendsApi.endLiveStream(matchId);
  }, [matchId]);

  // The free limit: stop at 5 hours (the server enforces it too).
  useEffect(() => {
    if (!stopAt || now < stopAt) return;
    endStream();
    showToast('The stream stopped at the 5-hour limit.', 'info', 4200);
  }, [now, stopAt, endStream]);

  const confirmEnd = useCallback((then) => {
    Alert.alert('End the stream?', 'Viewers will see the broadcast end.', [
      { text: 'Keep streaming', style: 'cancel' },
      { text: 'End stream', style: 'destructive', onPress: async () => { await endStream(); then?.(); } },
    ]);
  }, [endStream]);

  // Back while on air asks first — one stray swipe must not end a broadcast.
  useEffect(() => {
    const sub = navigation.addListener('beforeRemove', (e) => {
      if (!onAir) return;
      e.preventDefault();
      confirmEnd(() => navigation.dispatch(e.data.action));
    });
    const hw = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!onAir) return false;
      confirmEnd(() => navigation.goBack());
      return true;
    });
    return () => { sub(); hw.remove(); };
  }, [navigation, onAir, confirmEnd]);

  // One tap: the server makes the stream, the phone sends to it.
  const goLiveLocal = async () => {
    setPhase('connecting');
    const res = await legendsApi.startLiveStream(matchId);
    if (!res.success) { setPhase('setup'); showToast(res.error || 'Couldn’t start the stream.', 'error', 4200); return; }
    const d = res.data;
    setAllowance({ streamsLeft: d.streamsLeft, monthlyLimit: d.monthlyLimit });
    setStopAt(Date.now() + (d.maxSeconds || 5 * 3600) * 1000);
    try {
      await LiveStreamer.start(d.rtmpsUrl, d.streamKey);
    } catch (e) {
      setPhase('setup'); setStopAt(null);
      legendsApi.endLiveStream(matchId);
      showToast(e?.message || 'Couldn’t start the stream.', 'error', 4200);
    }
  };

  const goLive = async () => {
    if (mode === 'local') { goLiveLocal(); return; }
    const r = resolveTarget({ targetId, customUrl, key });
    if (r.error) { showToast(r.error, 'error'); return; }
    if (rememberKey) LiveStreamer.saveKey(targetId, r.key).catch(() => {});
    else LiveStreamer.clearKey(targetId).catch(() => {});
    // Spectators find the stream through the match's watch link.
    const link = watchUrl.trim();
    if (link && link !== (summary?.stream?.url || '')) {
      legendsApi.setMatchStream(matchId, link).then((res) => {
        if (!res.success) showToast(res.error || 'The watch link wasn’t saved — spectators won’t see WATCH.', 'error', 4200);
      });
    }
    setPhase('connecting');
    try {
      await LiveStreamer.start(r.ingest, r.key);
    } catch (e) {
      setPhase('setup');
      showToast(e?.message || 'Couldn’t start the stream.', 'error', 4200);
    }
  };

  const toggleMute = () => { const m = !muted; setMuted(m); LiveStreamer.setMuted(m); };

  if (!available) {
    return (
      <View style={[styles.fallback, { paddingTop: insets.top }]}>
        <ScreenHeader title="Go live" onBack={() => navigation.goBack()} />
        <EmptyState icon="video-off-outline" title="Phone streaming needs an app update"
          subtitle="This build doesn't include the camera encoder yet. Update the app, or stream with OBS using the overlay link from the Live stream sheet." />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      {/* photographed for the burned-in bar; sits behind the camera view */}
      <View pointerEvents="none" style={styles.barStage}>
        <ScoreBarOverlay ref={barRef} summary={summary} />
      </View>

      {permitted
        ? <LiveCameraView style={StyleSheet.absoluteFill} />
        : (
          <View style={[StyleSheet.absoluteFill, styles.noCam]}>
            <Icon name="camera-off-outline" size={40} color="#8d90a2" />
            <Text style={styles.noCamText}>Allow camera and microphone to stream from this phone.</Text>
            <TouchableOpacity style={styles.noCamBtn} onPress={() => Linking.openSettings()}>
              <Text style={styles.noCamBtnText}>Open settings</Text>
            </TouchableOpacity>
          </View>
        )}

      {/* top bar */}
      <View style={[styles.top, { paddingTop: insets.top + 6 }]} pointerEvents="box-none">
        <TouchableOpacity hitSlop={8} style={styles.round} onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Back">
          <Icon name="arrow-left" size={22} color="#fff" />
        </TouchableOpacity>
        {onAir ? (
          <View style={[styles.liveBadge, phase !== 'live' && styles.liveBadgeWait]}>
            {phase === 'live' ? <View style={styles.liveDot} /> : <ActivityIndicator size="small" color="#fff" />}
            <Text style={styles.liveText}>
              {phase === 'live' ? `LIVE  ${fmtOnAir(now - (startedAt || now))}` : phase === 'reconnecting' ? 'RECONNECTING…' : 'CONNECTING…'}
            </Text>
          </View>
        ) : <Text style={styles.title}>Go live</Text>}
        <View style={styles.round}>
          <Icon name={mode === 'local' ? 'broadcast' : STREAM_TARGETS[targetId].icon} size={20} color="#fff" />
        </View>
      </View>

      {onAir ? (
        <View style={[styles.liveControls, { paddingBottom: insets.bottom + 16 }]}>
          {!!stopAt && stopAt - now < 10 * 60 * 1000 && (
            <Text style={styles.limitWarn}>Stops in {fmtOnAir(stopAt - now)} — 5-hour limit</Text>
          )}
          <Text style={styles.bitrate}>{bitrate ? `${(bitrate / 1000000).toFixed(1)} Mbps` : ' '}</Text>
          <View style={styles.controlRow}>
            <TouchableOpacity hitSlop={8} style={styles.ctl} onPress={toggleMute} accessibilityRole="button" accessibilityLabel={muted ? 'Unmute microphone' : 'Mute microphone'}>
              <Icon name={muted ? 'microphone-off' : 'microphone'} size={24} color={muted ? RED : '#fff'} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.endBtn} onPress={() => confirmEnd()} accessibilityRole="button" accessibilityLabel="End stream">
              <View style={styles.endSquare} />
            </TouchableOpacity>
            <TouchableOpacity hitSlop={8} style={styles.ctl} onPress={() => LiveStreamer.switchCamera()} accessibilityRole="button" accessibilityLabel="Switch camera">
              <Icon name="camera-flip-outline" size={24} color="#fff" />
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheetWrap} pointerEvents="box-none">
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 4 }}>
              <View style={styles.hint}>
                <Icon name="phone-rotate-landscape" size={18} color={LIME} />
                <Text style={styles.hintText}>Hold the phone sideways for a landscape stream. Use a tripod and keep it on charge.</Text>
              </View>

              {mode === 'local' ? (
                <View style={styles.localCard}>
                  <Text style={styles.localTitle}>Stream this match on Local Legends</Text>
                  {[
                    ['account-group-outline', 'Spectators watch inside the app and on the shared match page'],
                    ['scoreboard-outline', 'The live score is on the video, updating with every ball'],
                    ['history', 'The replay stays for 30 days'],
                    ['gift-outline', allowance
                      ? `Free · ${allowance.streamsLeft} of ${allowance.monthlyLimit} streams left this month`
                      : 'Free · up to 8 matches a month, 5 hours each'],
                  ].map(([icon, text]) => (
                    <View key={icon} style={styles.localRow}>
                      <Icon name={icon} size={18} color={LIME} />
                      <Text style={styles.localText}>{text}</Text>
                    </View>
                  ))}
                  <TouchableOpacity onPress={() => setMode('own')} accessibilityRole="button" style={{ marginTop: 6 }}>
                    <Text style={styles.link}>Stream to your own YouTube or Facebook instead</Text>
                  </TouchableOpacity>
                </View>
              ) : (
              <>
              <TouchableOpacity onPress={() => setMode('local')} accessibilityRole="button" style={{ marginTop: 10 }}>
                <Text style={styles.link}>← Use Local Legends streaming (no keys needed)</Text>
              </TouchableOpacity>
              <Text style={styles.label}>STREAM TO</Text>
              <View style={styles.chips}>
                {TARGET_ORDER.map((id) => {
                  const t = STREAM_TARGETS[id];
                  const on = id === targetId;
                  return (
                    <TouchableOpacity key={id} style={[styles.chip, on && styles.chipOn]} onPress={() => setTargetId(id)}
                      accessibilityRole="button" accessibilityState={{ selected: on }}>
                      <Icon name={t.icon} size={16} color={on ? '#11150a' : '#dfe2f3'} />
                      <Text style={[styles.chipText, on && styles.chipTextOn]}>{t.name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {targetId === 'custom' && (
                <>
                  <Text style={styles.label}>SERVER URL</Text>
                  <TextInput style={styles.input} value={customUrl} onChangeText={setCustomUrl} placeholder="rtmps://…"
                    placeholderTextColor="#6b6f80" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
                </>
              )}

              <Text style={styles.label}>STREAM KEY</Text>
              <View style={styles.keyRow}>
                <TextInput style={[styles.input, { flex: 1 }]} value={key} onChangeText={setKey} placeholder="xxxx-xxxx-xxxx-xxxx-xxxx"
                  placeholderTextColor="#6b6f80" autoCapitalize="none" autoCorrect={false} secureTextEntry={!showKey}
                  // Not "password": iOS would offer to save the key to the user's
                  // passwords. oneTimeCode keeps the masking without that prompt.
                  textContentType={Platform.OS === 'ios' ? 'oneTimeCode' : 'none'} autoComplete="off" importantForAutofill="no" />
                <TouchableOpacity hitSlop={8} style={styles.eye} onPress={() => setShowKey((v) => !v)} accessibilityRole="button" accessibilityLabel={showKey ? 'Hide key' : 'Show key'}>
                  <Icon name={showKey ? 'eye-off-outline' : 'eye-outline'} size={20} color="#dfe2f3" />
                </TouchableOpacity>
              </View>
              <Text style={styles.help}>{target.keyHelp}. It stays on this phone.</Text>
              <View style={styles.switchRow}>
                <Text style={styles.switchText}>Remember the key on this phone</Text>
                <Switch value={rememberKey} onValueChange={setRememberKey} trackColor={{ true: LIME }} />
              </View>

              <Text style={styles.label}>WATCH LINK FOR SPECTATORS</Text>
              <TextInput style={styles.input} value={watchUrl} onChangeText={setWatchUrl} placeholder={target.watchHint}
                placeholderTextColor="#6b6f80" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
              <Text style={styles.help}>Shown as WATCH on the scorecard and the shared match page.</Text>

              {target.tips.map((tip) => (
                <View key={tip} style={styles.tip}><Icon name="information-outline" size={14} color="#8d90a2" /><Text style={styles.tipText}>{tip}</Text></View>
              ))}
              {targetId === 'youtube' && (
                <TouchableOpacity onPress={() => Linking.openURL(YT_HELP)} accessibilityRole="link">
                  <Text style={styles.link}>YouTube's live streaming requirements</Text>
                </TouchableOpacity>
              )}
              </>
              )}
            </ScrollView>
            <TouchableOpacity style={[styles.goBtn, (!permitted || (mode === 'own' && !key.trim())) && styles.goBtnOff]} onPress={goLive}
              disabled={!permitted || (mode === 'own' && !key.trim())} accessibilityRole="button" accessibilityLabel="Go live">
              <View style={styles.goDot} />
              <Text style={styles.goText}>GO LIVE</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  fallback: { flex: 1, backgroundColor: '#0f131f' },
  barStage: { position: 'absolute', top: 0, left: 0, width: BAR_WIDTH, height: BAR_HEIGHT },
  noCam: { alignItems: 'center', justifyContent: 'center', padding: 32, backgroundColor: '#0f131f' },
  noCamText: { color: '#dfe2f3', fontSize: 15, fontWeight: '700', textAlign: 'center', marginTop: 12 },
  noCamBtn: { marginTop: 16, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 20, backgroundColor: '#262a37' },
  noCamBtnText: { color: '#fff', fontWeight: '800' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  round: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' },
  title: { color: '#fff', fontSize: 18, fontWeight: '900', letterSpacing: 0.3 },
  liveBadge: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, height: 34, borderRadius: 17, backgroundColor: RED },
  liveBadgeWait: { backgroundColor: 'rgba(0,0,0,0.6)' },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#fff' },
  liveText: { color: '#fff', fontSize: 13, fontWeight: '900', letterSpacing: 1, fontVariant: ['tabular-nums'] },
  liveControls: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  bitrate: { color: '#dfe2f3', fontSize: 12, fontWeight: '800', marginBottom: 10, textShadowColor: '#000', textShadowRadius: 4 },
  controlRow: { flexDirection: 'row', alignItems: 'center', gap: 36 },
  ctl: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.5)' },
  endBtn: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  endSquare: { width: 28, height: 28, borderRadius: 6, backgroundColor: RED },
  sheetWrap: { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '72%' },
  sheet: { backgroundColor: 'rgba(15,19,31,0.96)', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 14 },
  hint: { flexDirection: 'row', gap: 8, alignItems: 'center', padding: 10, borderRadius: 12, backgroundColor: 'rgba(171,214,0,0.1)', marginBottom: 4 },
  hintText: { flex: 1, color: '#dfe2f3', fontSize: 12, fontWeight: '700' },
  label: { color: '#8d90a2', fontSize: 11, fontWeight: '900', letterSpacing: 1, marginTop: 14, marginBottom: 6 },
  chips: { flexDirection: 'row', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 36, borderRadius: 18, backgroundColor: '#262a37' },
  chipOn: { backgroundColor: LIME },
  chipText: { color: '#dfe2f3', fontWeight: '800', fontSize: 13 },
  chipTextOn: { color: '#11150a' },
  input: { height: 46, borderRadius: 12, paddingHorizontal: 14, backgroundColor: '#171b28', color: '#fff', fontSize: 15, fontWeight: '700', borderWidth: 1, borderColor: '#262a37' },
  keyRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eye: { width: 46, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#171b28', borderWidth: 1, borderColor: '#262a37' },
  help: { color: '#8d90a2', fontSize: 12, marginTop: 6 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  switchText: { color: '#dfe2f3', fontSize: 13, fontWeight: '700' },
  tip: { flexDirection: 'row', gap: 6, marginTop: 10 },
  tipText: { flex: 1, color: '#8d90a2', fontSize: 12 },
  link: { color: LIME, fontSize: 12, fontWeight: '800', marginTop: 10 },
  localCard: { marginTop: 14, gap: 10 },
  localTitle: { color: '#fff', fontSize: 18, fontWeight: '900', letterSpacing: -0.2, marginBottom: 2 },
  localRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  localText: { flex: 1, color: '#dfe2f3', fontSize: 14, fontWeight: '700' },
  limitWarn: { color: '#f5c968', fontSize: 13, fontWeight: '900', marginBottom: 6, textShadowColor: '#000', textShadowRadius: 4 },
  goBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 54, borderRadius: 27, backgroundColor: RED, marginTop: 14 },
  goBtnOff: { opacity: 0.45 },
  goDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#fff' },
  goText: { color: '#fff', fontSize: 17, fontWeight: '900', letterSpacing: 1.5 },
});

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
import { useTheme } from '../theme/ThemeContext';
import { radius, space, type, radius as radiusScale } from '../theme/tokens';
import { haptic } from '../utils/haptics';

const SUMMARY_POLL_MS = 5000;
// The camera UI is dark in every theme on purpose: it sits on a live camera
// picture, where a light sheet would glare and wash the preview out. So its
// colours are this fixed set rather than the theme's; sizes, gaps and corners
// are the shared tokens.
const CAM = {
  lime: '#abd600', red: '#ff4d4d', amber: '#f5c968', white: '#fff', ink: '#dfe2f3', muted: '#8d90a2',
  faint: '#6b6f80', field: '#171b28', raised: '#262a37', base: '#0f131f', onLime: '#11150a',
  sheet: 'rgba(15,19,31,0.96)', scrim: 'rgba(0,0,0,0.45)', scrimStrong: 'rgba(0,0,0,0.6)', limeWash: 'rgba(171,214,0,0.1)',
};
const LIME = CAM.lime;
const RED = CAM.red;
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
  const DS = useTheme().colors;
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

  const goBlocked = !permitted ? 'Allow the camera and microphone first.'
    : mode === 'own' && !key.trim() ? `Paste your ${target.name} stream key to go live.` : null;

  const toggleMute = () => { const m = !muted; setMuted(m); LiveStreamer.setMuted(m); };

  if (!available) {
    // Not the camera UI, so it follows the theme like any other screen; the
    // header owns the safe-area inset (this padded it twice).
    return (
      <View style={[styles.fallback, { backgroundColor: DS.bg }]}>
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
            <Icon name="camera-off-outline" size={40} color={CAM.muted} />
            <Text style={styles.noCamText}>Allow camera and microphone to stream from this phone.</Text>
            <TouchableOpacity style={styles.noCamBtn} onPress={() => Linking.openSettings()} accessibilityRole="button">
              <Text style={styles.noCamBtnText}>Open settings</Text>
            </TouchableOpacity>
          </View>
        )}

      {/* top bar */}
      <View style={[styles.top, { paddingTop: insets.top + 6 }]} pointerEvents="box-none">
        <TouchableOpacity hitSlop={8} style={styles.round} onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Back">
          <Icon name="arrow-left" size={22} color={CAM.white} />
        </TouchableOpacity>
        {onAir ? (
          <View style={[styles.liveBadge, phase !== 'live' && styles.liveBadgeWait]}>
            {phase === 'live' ? <View style={styles.liveDot} /> : <ActivityIndicator size="small" color={CAM.white} />}
            <Text style={styles.liveText}>
              {phase === 'live' ? `LIVE  ${fmtOnAir(now - (startedAt || now))}` : phase === 'reconnecting' ? 'RECONNECTING…' : 'CONNECTING…'}
            </Text>
          </View>
        ) : <Text style={styles.title}>Go live</Text>}
        <View style={styles.round}>
          <Icon name={mode === 'local' ? 'broadcast' : STREAM_TARGETS[targetId].icon} size={20} color={CAM.white} />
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
              <Icon name={muted ? 'microphone-off' : 'microphone'} size={24} color={muted ? RED : CAM.white} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.endBtn} onPress={() => confirmEnd()} accessibilityRole="button" accessibilityLabel="End stream">
              <View style={styles.endSquare} />
            </TouchableOpacity>
            <TouchableOpacity hitSlop={8} style={styles.ctl} onPress={() => LiveStreamer.switchCamera()} accessibilityRole="button" accessibilityLabel="Switch camera">
              <Icon name="camera-flip-outline" size={24} color={CAM.white} />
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
                  <TouchableOpacity onPress={() => setMode('own')} accessibilityRole="button" hitSlop={8} style={{ marginTop: space.xs + 2 }}>
                    <Text style={styles.link}>Stream to your own YouTube or Facebook instead</Text>
                  </TouchableOpacity>
                </View>
              ) : (
              <>
              <TouchableOpacity onPress={() => setMode('local')} accessibilityRole="button" hitSlop={8}
                accessibilityLabel="Use Local Legends streaming instead, no keys needed" style={styles.linkRow}>
                <Icon name="arrow-left" size={14} color={LIME} />
                <Text style={[styles.link, { marginTop: 0 }]}>Use Local Legends streaming (no keys needed)</Text>
              </TouchableOpacity>
              <Text style={styles.label} accessibilityRole="header">STREAM TO</Text>
              <View style={styles.chips} accessibilityRole="radiogroup">
                {TARGET_ORDER.map((id) => {
                  const t = STREAM_TARGETS[id];
                  const on = id === targetId;
                  return (
                    <TouchableOpacity key={id} style={[styles.chip, on && styles.chipOn]} onPress={() => { haptic.tick(); setTargetId(id); }}
                      accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`Stream to ${t.name}`}>
                      <Icon name={t.icon} size={16} color={on ? CAM.onLime : CAM.ink} />
                      <Text style={[styles.chipText, on && styles.chipTextOn]}>{t.name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {targetId === 'custom' && (
                <>
                  <Text style={styles.label} accessibilityRole="header">SERVER URL</Text>
                  <TextInput style={styles.input} value={customUrl} onChangeText={setCustomUrl} placeholder="rtmps://…" accessibilityLabel="Server URL"
                    placeholderTextColor={CAM.faint} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
                </>
              )}

              <Text style={styles.label} accessibilityRole="header">STREAM KEY</Text>
              <View style={styles.keyRow}>
                <TextInput style={[styles.input, { flex: 1 }]} value={key} onChangeText={setKey} placeholder="xxxx-xxxx-xxxx-xxxx-xxxx" accessibilityLabel={`${target.name} stream key`}
                  placeholderTextColor={CAM.faint} autoCapitalize="none" autoCorrect={false} secureTextEntry={!showKey}
                  // Not "password": iOS would offer to save the key to the user's
                  // passwords. oneTimeCode keeps the masking without that prompt.
                  textContentType={Platform.OS === 'ios' ? 'oneTimeCode' : 'none'} autoComplete="off" importantForAutofill="no" />
                <TouchableOpacity hitSlop={8} style={styles.eye} onPress={() => setShowKey((v) => !v)} accessibilityRole="button" accessibilityLabel={showKey ? 'Hide key' : 'Show key'}>
                  <Icon name={showKey ? 'eye-off-outline' : 'eye-outline'} size={20} color={CAM.ink} />
                </TouchableOpacity>
              </View>
              <Text style={styles.help}>{target.keyHelp}. It stays on this phone.</Text>
              <View style={styles.switchRow}>
                <Text style={styles.switchText}>Remember the key on this phone</Text>
                <Switch value={rememberKey} onValueChange={setRememberKey} trackColor={{ true: LIME }} accessibilityLabel="Remember the key on this phone" />
              </View>

              <Text style={styles.label} accessibilityRole="header">WATCH LINK FOR SPECTATORS</Text>
              <TextInput style={styles.input} value={watchUrl} onChangeText={setWatchUrl} placeholder={target.watchHint} accessibilityLabel="Watch link for spectators"
                placeholderTextColor={CAM.faint} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
              <Text style={styles.help}>Shown as WATCH on the scorecard and the shared match page.</Text>

              {target.tips.map((tip) => (
                <View key={tip} style={styles.tip}><Icon name="information-outline" size={14} color={CAM.muted} /><Text style={styles.tipText}>{tip}</Text></View>
              ))}
              {targetId === 'youtube' && (
                <TouchableOpacity onPress={() => Linking.openURL(YT_HELP)} accessibilityRole="link">
                  <Text style={styles.link}>YouTube's live streaming requirements</Text>
                </TouchableOpacity>
              )}
              </>
              )}
            </ScrollView>
            {/* A disabled GO LIVE says why, instead of just greying out. */}
            {!!goBlocked && <Text style={styles.goWhy}>{goBlocked}</Text>}
            <TouchableOpacity style={[styles.goBtn, !!goBlocked && styles.goBtnOff]} onPress={() => { haptic.impact(); goLive(); }}
              disabled={!!goBlocked} accessibilityRole="button" accessibilityLabel="Go live"
              accessibilityState={{ disabled: !!goBlocked }} accessibilityHint={goBlocked || undefined}>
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
  fallback: { flex: 1 },
  barStage: { position: 'absolute', top: 0, left: 0, width: BAR_WIDTH, height: BAR_HEIGHT },
  noCam: { alignItems: 'center', justifyContent: 'center', padding: 32, backgroundColor: CAM.base },
  noCamText: { color: CAM.ink, fontSize: type.subhead.fontSize, fontWeight: '700', textAlign: 'center', marginTop: 12 },
  noCamBtn: { marginTop: 16, paddingHorizontal: 18, paddingVertical: 10, borderRadius: radius.xl, backgroundColor: CAM.raised },
  noCamBtnText: { color: CAM.white, fontWeight: '800' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  round: { width: 42, height: 42, borderRadius: radiusScale.full, alignItems: 'center', justifyContent: 'center', backgroundColor: CAM.scrim },
  title: { color: CAM.white, fontSize: type.headline.fontSize, fontWeight: '900', letterSpacing: 0.3 },
  liveBadge: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, height: 34, borderRadius: radiusScale.full, backgroundColor: RED },
  liveBadgeWait: { backgroundColor: CAM.scrimStrong },
  liveDot: { width: 8, height: 8, borderRadius: radiusScale.full, backgroundColor: CAM.white },
  liveText: { color: CAM.white, fontSize: type.footnote.fontSize, fontWeight: '900', letterSpacing: 1, fontVariant: ['tabular-nums'] },
  liveControls: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  bitrate: { color: CAM.ink, fontSize: type.caption.fontSize, fontWeight: '800', marginBottom: 10, textShadowColor: '#000', textShadowRadius: 4 },
  controlRow: { flexDirection: 'row', alignItems: 'center', gap: 36 },
  ctl: { width: 52, height: 52, borderRadius: radiusScale.full, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.5)' },
  endBtn: { width: 76, height: 76, borderRadius: radiusScale.full, borderWidth: 4, borderColor: CAM.white, alignItems: 'center', justifyContent: 'center' },
  endSquare: { width: 28, height: 28, borderRadius: radiusScale.sm, backgroundColor: RED },
  sheetWrap: { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '72%' },
  sheet: { backgroundColor: CAM.sheet, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 14 },
  hint: { flexDirection: 'row', gap: 8, alignItems: 'center', padding: 10, borderRadius: radius.md, backgroundColor: CAM.limeWash, marginBottom: 4 },
  hintText: { flex: 1, color: CAM.ink, fontSize: type.caption.fontSize, fontWeight: '700' },
  label: { color: CAM.muted, fontSize: type.micro.fontSize, fontWeight: '900', letterSpacing: 1, marginTop: 14, marginBottom: 6 },
  chips: { flexDirection: 'row', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 36, borderRadius: radiusScale.full, backgroundColor: CAM.raised },
  chipOn: { backgroundColor: LIME },
  chipText: { color: CAM.ink, fontWeight: '800', fontSize: type.footnote.fontSize },
  chipTextOn: { color: CAM.onLime },
  input: { height: 46, borderRadius: radius.md, paddingHorizontal: 14, backgroundColor: CAM.field, color: CAM.white, fontSize: type.subhead.fontSize, fontWeight: '700', borderWidth: 1, borderColor: CAM.raised },
  keyRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eye: { width: 46, height: 46, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: CAM.field, borderWidth: 1, borderColor: CAM.raised },
  help: { color: CAM.muted, fontSize: type.caption.fontSize, marginTop: 6 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  switchText: { color: CAM.ink, fontSize: type.footnote.fontSize, fontWeight: '700' },
  tip: { flexDirection: 'row', gap: 6, marginTop: 10 },
  tipText: { flex: 1, color: CAM.muted, fontSize: type.caption.fontSize },
  link: { color: LIME, fontSize: type.caption.fontSize, fontWeight: '800', marginTop: 10 },
  localCard: { marginTop: 14, gap: 10 },
  localTitle: { color: CAM.white, fontSize: type.headline.fontSize, fontWeight: '900', letterSpacing: -0.2, marginBottom: 2 },
  localRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  localText: { flex: 1, color: CAM.ink, fontSize: type.callout.fontSize, fontWeight: '700' },
  limitWarn: { color: CAM.amber, fontSize: type.footnote.fontSize, fontWeight: '900', marginBottom: 6, textShadowColor: '#000', textShadowRadius: 4 },
  goBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 54, borderRadius: radiusScale.full, backgroundColor: RED, marginTop: 14 },
  goBtnOff: { opacity: 0.45 },
  goWhy: { color: CAM.muted, fontSize: type.caption.fontSize, textAlign: 'center', marginTop: space.md },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2, marginTop: space.sm + 2 },
  goDot: { width: 12, height: 12, borderRadius: radiusScale.full, backgroundColor: CAM.white },
  goText: { color: CAM.white, fontSize: type.headline.fontSize, fontWeight: '900', letterSpacing: 1.5 },
});

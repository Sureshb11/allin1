// In-app player for streams sent through our own video service (Cloudflare
// Stream). Spectators never leave the app: WATCH on the scorecard opens this.
//
// It asks the API what there is to play — the live broadcast, a replay, or
// "starting" (the phone has gone live but its video hasn't reached the service
// yet) — and keeps asking while there is nothing to show yet.
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Modal, TouchableOpacity, StyleSheet, ActivityIndicator, StatusBar } from 'react-native';
import Video from 'react-native-video';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import legendsApi from '../services/LegendsApi';
import { type as typeScale, radius as radiusScale, fixed } from '../theme/tokens';

// The in-app video player is dark in every theme, like the camera UI: it sits
// on video, where a light chrome would glare. One named set, not theme tokens.
const PLAYER = { accent: '#abd600', live: '#ff4d4d', ink: '#dfe2f3', muted: '#8d90a2' }; // ui-guard: allow (fixed player chrome)

const RETRY_MS = 5000;

const MESSAGES = {
  starting: 'The stream is starting — the video will appear in a few seconds.',
  processing: 'The match has just finished streaming. The replay will be ready in about a minute.',
  none: 'There’s no video for this match.',
  error: 'Couldn’t load the video. Check your connection.',
};

export default function LiveVideoModal({ visible, matchId, title, onClose }) {
  const insets = useSafeAreaInsets();
  const [info, setInfo] = useState(null);      // { state, playbackUrl }
  const [failed, setFailed] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const timer = useRef(null);

  useEffect(() => {
    if (!visible || !matchId) return undefined;
    let alive = true;
    const load = async () => {
      const r = await legendsApi.getLiveStream(matchId);
      if (!alive) return;
      if (!r.success) { setInfo({ state: 'error' }); return; }
      setInfo(r.data);
      setFailed(false);
      // Nothing playable yet: look again shortly.
      if (!r.data?.playbackUrl || r.data.state === 'starting' || r.data.state === 'processing') {
        timer.current = setTimeout(load, RETRY_MS);
      }
    };
    setInfo(null); setFailed(false); setBuffering(true);
    load();
    return () => { alive = false; clearTimeout(timer.current); };
  }, [visible, matchId]);

  const state = failed ? 'error' : info?.state;
  const playable = !!info?.playbackUrl && (state === 'live' || state === 'replay');

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
      <StatusBar barStyle="light-content" />
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <View style={styles.head}>
          <TouchableOpacity hitSlop={8} onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="Close video">
            <Icon name="close" size={22} color={fixed.white} />
          </TouchableOpacity>
          <Text style={styles.title} numberOfLines={1}>{title || 'Match video'}</Text>
          {state === 'live' && <View style={styles.live}><View style={styles.liveDot} /><Text style={styles.liveText}>LIVE</Text></View>}
          {state === 'replay' && <View style={styles.replay}><Text style={styles.replayText}>REPLAY</Text></View>}
        </View>

        <View style={styles.stage}>
          {playable ? (
            <>
              <Video
                source={{ uri: info.playbackUrl }}
                style={StyleSheet.absoluteFill}
                resizeMode="contain"
                controls
                onLoad={() => setBuffering(false)}
                onBuffer={({ isBuffering }) => setBuffering(isBuffering)}
                onError={() => { setFailed(true); }}
              />
              {buffering && <ActivityIndicator style={styles.spinner} size="large" color={fixed.white} />}
            </>
          ) : (
            <View style={styles.wait}>
              {(!info || state === 'starting' || state === 'processing') && <ActivityIndicator size="large" color={PLAYER.accent} />}
              {info && <Text style={styles.waitText}>{MESSAGES[state] || MESSAGES.none}</Text>}
            </View>
          )}
        </View>
        <Text style={[styles.note, { paddingBottom: insets.bottom + 12 }]}>
          {state === 'live' ? 'The video runs a few seconds behind the live score.' : ' '}
        </Text>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: fixed.black },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8 },
  close: { width: 40, height: 40, borderRadius: radiusScale.full, alignItems: 'center', justifyContent: 'center', backgroundColor: fixed.whiteA(0.12) },
  title: { flex: 1, color: fixed.white, fontSize: typeScale.body.fontSize, fontWeight: '800' },
  live: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, height: 26, borderRadius: radiusScale.full, backgroundColor: PLAYER.live },
  liveDot: { width: 7, height: 7, borderRadius: radiusScale.full, backgroundColor: fixed.white },
  liveText: { color: fixed.white, fontSize: typeScale.caption.fontSize, fontWeight: '900', letterSpacing: 1 },
  replay: { paddingHorizontal: 10, height: 26, borderRadius: radiusScale.full, justifyContent: 'center', backgroundColor: fixed.whiteA(0.16) },
  replayText: { color: fixed.white, fontSize: typeScale.caption.fontSize, fontWeight: '900', letterSpacing: 1 },
  stage: { flex: 1, justifyContent: 'center' },
  spinner: { position: 'absolute', alignSelf: 'center' },
  wait: { alignItems: 'center', paddingHorizontal: 32, gap: 14 },
  waitText: { color: PLAYER.ink, fontSize: typeScale.subhead.fontSize, fontWeight: '700', textAlign: 'center', lineHeight: 21 },
  note: { color: PLAYER.muted, fontSize: typeScale.caption.fontSize, textAlign: 'center', paddingTop: 8 },
});

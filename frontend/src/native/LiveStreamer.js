// JS side of the phone encoder (ios/LocalPods/LiveStreamer, android
// com.local.legends.livestream). One camera view at a time: the module's
// methods act on whichever LiveCameraView is mounted.
//
// Until the app is rebuilt with the native code, `available` is false and the
// Go Live screen says so instead of crashing on a missing view manager.
import React from 'react';
import { NativeModules, NativeEventEmitter, requireNativeComponent, UIManager, Platform } from 'react-native';

const VIEW = 'LLLiveCameraView';
const Native = NativeModules.LiveStreamer;

export const available = !!Native && !!(UIManager.getViewManagerConfig
  ? UIManager.getViewManagerConfig(VIEW)
  : UIManager[VIEW]);

const NativeView = available ? requireNativeComponent(VIEW) : null;

export function LiveCameraView(props) {
  return NativeView ? <NativeView {...props} /> : null;
}

const emitter = available ? new NativeEventEmitter(Native) : null;

// Events: { type: 'connecting' | 'live' | 'reconnecting' | 'failed' | 'stopped' | 'bitrate', message?, bitrate? }
export function onStreamEvent(cb) {
  if (!emitter) return () => {};
  const sub = emitter.addListener('LiveStreamerEvent', cb);
  return () => sub.remove();
}

const call = (name, ...args) => (available && Native[name] ? Native[name](...args) : Promise.resolve(null));

export const LiveStreamer = {
  // url = ingest server (rtmps://…/live2), key = the channel's stream key.
  start: (url, key, opts = {}) => call('start', url, key, {
    width: 1280, height: 720, fps: 30, videoBitrate: 2500000, audioBitrate: 128000, ...opts,
  }),
  stop: () => call('stop'),
  switchCamera: () => call('switchCamera'),
  setMuted: (muted) => call('setMuted', !!muted),
  // A PNG (base64, no data: prefix) laid across the bottom of the video.
  setOverlay: (base64Png) => call('setOverlay', base64Png || null),
  // The key lives in the Keychain / EncryptedSharedPreferences, never AsyncStorage.
  saveKey: (target, key) => call('saveKey', target, key),
  loadKey: (target) => call('loadKey', target),
  clearKey: (target) => call('clearKey', target),
  platform: Platform.OS,
};

export default LiveStreamer;

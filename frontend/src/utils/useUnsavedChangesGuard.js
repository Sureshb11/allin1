// useUnsavedChangesGuard — ask before a back gesture throws away form edits.
//
// Edit Profile / Edit Team / Club Profile / Create Listing used to discard
// everything silently on back (header arrow, iOS swipe, Android back). Only the
// Tournament wizard asked. Now a form opts in with one line:
//
//   const { markSaved } = useUnsavedChangesGuard(profile, { ready: loaded });
//   …on a successful save:  markSaved(); navigation.goBack();
//
// `value` is the form state; it's compared (as JSON) with a baseline taken each
// time `ready` turns true — i.e. once the screen's data has loaded — so loading
// the saved values never counts as an edit. `markSaved()` lets the very next
// navigation through without asking (the save already happened).
import { useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import { useNavigation } from '@react-navigation/native';

const snap = (v) => {
  try { return JSON.stringify(v); } catch (e) { return String(Math.random()); }
};

export default function useUnsavedChangesGuard(value, {
  ready = true,
  title = 'Discard changes?',
  message = "You have edits that haven't been saved.",
} = {}) {
  const navigation = useNavigation();
  const baseline = useRef(null);
  const wasReady = useRef(false);
  const current = useRef(value);
  const allowNext = useRef(false);
  current.current = value;

  // (Re)take the baseline whenever the data becomes ready.
  useEffect(() => {
    if (ready && !wasReady.current) baseline.current = snap(value);
    wasReady.current = ready;
  });

  useEffect(() => navigation.addListener('beforeRemove', (e) => {
    if (allowNext.current) { allowNext.current = false; return; }
    if (baseline.current === null || snap(current.current) === baseline.current) return;
    e.preventDefault();
    Alert.alert(title, message, [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => navigation.dispatch(e.data.action) },
    ]);
  }), [navigation, title, message]);

  return {
    markSaved: () => { allowNext.current = true; baseline.current = snap(current.current); },
  };
}

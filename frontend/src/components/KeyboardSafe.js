// KeyboardSafe — keeps form fields and their submit button above the keyboard.
//
// Android needs nothing: the manifest sets windowSoftInputMode="adjustResize",
// so the OS already shrinks the window (adding 'height' there would double the
// shift — see ChatScreen). iOS never resizes, so a bottom sheet inside a
// <Modal> is simply covered by the keyboard. This pads it up on iOS only.
//
//   <Modal …>
//     <KeyboardSafe>
//       <View style={overlay}>…sheet with TextInputs…</View>
//     </KeyboardSafe>
//   </Modal>
import React from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';

export default function KeyboardSafe({ style, children, offset = 0 }) {
  return (
    <KeyboardAvoidingView
      style={[styles.fill, style]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={offset}>
      {children}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });

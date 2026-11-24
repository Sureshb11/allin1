// FormScreen — the body of a full-screen form: it scrolls, keeps the focused
// field above the keyboard, and pins the main action to the bottom.
//
//   <FormScreen footer={<Button label="Save" fullWidth loading={saving} onPress={save} />}>
//     <TextField label="Name" … />
//   </FormScreen>
//
// - iOS lifts the content by the keyboard (KeyboardAvoidingView, offset by the
//   stack header so the last field isn't hidden behind it); Android resizes
//   the window itself (adjustResize), so it needs no help.
// - Taps reach buttons while the keyboard is up, and dragging the form
//   dismisses it.
// - `footer` sits under the scroll area, on the surface, above the home
//   indicator — and rides up with the keyboard, so Save is always reachable.
import React, { useContext, useEffect, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { HeaderHeightContext } from '@react-navigation/elements';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeContext';
import { space } from '../../theme/tokens';

export default function FormScreen({ children, footer, contentContainerStyle, style, scrollRef, ...rest }) {
  const DS = useTheme().colors;
  const insets = useSafeAreaInsets();
  const headerHeight = useContext(HeaderHeightContext) || 0;
  // With the keyboard up there's no home indicator under the footer, so its
  // safe-area padding would only leave a gap between Save and the keys.
  const [kbUp, setKbUp] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKbUp(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKbUp(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return (
    <KeyboardAvoidingView
      style={[{ flex: 1, backgroundColor: DS.bg }, style]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? headerHeight : 0}
    >
      <ScrollView
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        contentContainerStyle={[{ padding: space.lg, paddingBottom: footer ? space.xl : insets.bottom + space.xl }, contentContainerStyle]}
        showsVerticalScrollIndicator={false}
        {...rest}
      >
        {children}
      </ScrollView>
      {footer ? (
        <View style={{
          paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: kbUp ? space.md : Math.max(insets.bottom, space.md),
          backgroundColor: DS.surface, borderTopWidth: 1, borderTopColor: DS.border,
        }}>
          {footer}
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

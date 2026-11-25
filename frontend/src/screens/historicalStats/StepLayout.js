// The one layout for the historical-stats flow (Question → Source → Upload →
// Done). The four screens each drew their own top bar, 32pt title and footer,
// a little differently; this is that layout once: the standard header (back,
// optional Skip), the step strip, title + subtitle, a scrolling body and a
// pinned footer.
import React from 'react';
import { View, ScrollView, StatusBar, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeContext';
import ScreenHeader, { HeaderAction } from '../../components/ScreenHeader';
import { AppText, Steps } from '../../components/ui';
import { space } from '../../theme/tokens';

// Question is a yes/no before the flow proper, so it has no step.
export const HS_STEPS = ['Source', 'Upload', 'Done'];

export default function StepLayout({ step, title, subtitle, onSkip, back = true, footer, children }) {
  const { colors: DS, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { backgroundColor: DS.bg }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={DS.bg} />
      <ScreenHeader title="Past stats" back={back}
        right={onSkip ? <HeaderAction label="Skip" onPress={onSkip} accessibilityLabel="Skip importing past stats" /> : undefined} />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {step != null && <Steps steps={HS_STEPS} current={step} style={{ marginBottom: space.xl }} />}
        <AppText variant="title1" accessibilityRole="header">{title}</AppText>
        {!!subtitle && <AppText variant="callout" weight="400" tone="muted" style={{ marginTop: space.sm, marginBottom: space.xl }}>{subtitle}</AppText>}
        {children}
      </ScrollView>
      {footer ? <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>{footer}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space['3xl'] },
  footer: { paddingHorizontal: space.xl, paddingTop: space.md },
});

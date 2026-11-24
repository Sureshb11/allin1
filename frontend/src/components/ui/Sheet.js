// Sheet — the bottom sheet for filters, pickers and short tasks, themed once.
// A thin wrapper on @gorhom/bottom-sheet's modal (the provider is in App.js).
//
//   const sheet = useRef(null);
//   <Button label="Filters" onPress={() => sheet.current?.present()} />
//   <Sheet ref={sheet} title="Filters" onDismiss={…}>
//     …content…
//   </Sheet>
//
// Sizes itself to its content unless `snapPoints` are given; long content goes
// in <Sheet.Scroll>, which hands the drag back to the sheet at the right moment
// (a plain ScrollView inside a sheet doesn't scroll).
import React, { forwardRef, useCallback } from 'react';
import { Platform, View } from 'react-native';
import { BottomSheetModal, BottomSheetBackdrop, BottomSheetView, BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeContext';
import { radius, space } from '../../theme/tokens';
import AppText from './AppText';
import IconButton from './IconButton';

const Sheet = forwardRef(function Sheet({ title, subtitle, snapPoints, onDismiss, children, closeLabel = 'Close', footer }, ref) {
  const DS = useTheme().colors;
  const insets = useSafeAreaInsets();
  const backdrop = useCallback((p) => (
    <BottomSheetBackdrop {...p} appearsOnIndex={0} disappearsOnIndex={-1} opacity={0.6} pressBehavior="close" />
  ), []);
  const dynamic = !snapPoints;
  return (
    <BottomSheetModal
      ref={ref}
      snapPoints={snapPoints}
      enableDynamicSizing={dynamic}
      enablePanDownToClose
      onDismiss={onDismiss}
      backdropComponent={backdrop}
      topInset={insets.top}
      keyboardBehavior={Platform.OS === 'ios' ? 'interactive' : 'extend'}
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize"
      backgroundStyle={{
        backgroundColor: DS.surface, borderTopLeftRadius: radius.xxl, borderTopRightRadius: radius.xxl,
        borderWidth: DS.mode === 'sunlight' ? 1.5 : 0, borderColor: DS.border,
      }}
      handleIndicatorStyle={{ backgroundColor: DS.textMuted, width: 40, opacity: 0.5 }}
      accessibilityViewIsModal
    >
      {/* With fixed snap points the body fills the sheet, so a Sheet.Scroll given
          flex: 1 takes the space between the title and the footer. */}
      <BottomSheetView style={[{ paddingBottom: Math.max(insets.bottom, space.lg) }, !dynamic && { flex: 1 }]}>
        {!!title && (
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.xl, paddingBottom: space.md, gap: space.md }}>
            <View style={{ flex: 1 }}>
              <AppText variant="title3" accessibilityRole="header">{title}</AppText>
              {!!subtitle && <AppText variant="footnote" tone="muted" style={{ marginTop: 2 }}>{subtitle}</AppText>}
            </View>
            <IconButton icon="close" label={closeLabel} variant="filled" size={34} onPress={() => ref?.current?.dismiss()} />
          </View>
        )}
        {children}
        {!!footer && <View style={{ paddingHorizontal: space.xl, paddingTop: space.md }}>{footer}</View>}
      </BottomSheetView>
    </BottomSheetModal>
  );
});

Sheet.Scroll = function SheetScroll({ children, style, contentContainerStyle, ...rest }) {
  return (
    <BottomSheetScrollView style={style} contentContainerStyle={[{ paddingHorizontal: space.xl }, contentContainerStyle]} {...rest}>
      {children}
    </BottomSheetScrollView>
  );
};

export default Sheet;

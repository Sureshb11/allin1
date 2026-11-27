// SheetModal — a sheet that can open on the landscape scoring screen.
//
// A drop-in for React Native's <Modal> in the scoring sheets. Two things change:
//  1. iOS presents a Modal portrait-only unless told otherwise, which would
//     spin a landscape scorer back upright every time a sheet opened. The
//     scoring screen may be landscape, so the sheets may be too (what the
//     window can actually turn to is still decided by the orientation lock).
//  2. In landscape the screen is short (~400pt), so a sheet that fits a
//     portrait phone may not. The whole overlay goes in a ScrollView: the sheet
//     still sits at the bottom when it fits, and scrolls when it doesn't.
// In portrait it renders exactly what <Modal> did.
//
// `scroll={false}` skips the ScrollView for a sheet that already scrolls inside
// a percentage height of its own (a % height has nothing to resolve against
// inside a ScrollView).
import { Modal, ScrollView, useWindowDimensions } from 'react-native';

const ORIENTATIONS = ['portrait', 'landscape-left', 'landscape-right'];

export function SheetModal({ children, scroll = true, ...props }) {
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  return (
    <Modal {...props} supportedOrientations={ORIENTATIONS}>
      {landscape && scroll ? (
        <ScrollView
          bounces={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ flexGrow: 1 }}>
          {children}
        </ScrollView>
      ) : children}
    </Modal>
  );
}

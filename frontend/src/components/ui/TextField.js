// TextField — the form field for new and converted forms (the two older kits,
// components/create and components/FormKit, move onto this as their screens
// are touched).
//
//   <TextField label="Team name" value={name} onChangeText={setName} required error={errors.name} />
//   <TextField label="Password" secure helper="At least 8 characters" />
//   <TextField label="About" multiline maxLength={280} />
//
// Label above, helper or error below (errors are announced to screen readers),
// an accent border while focused, 48pt minimum height, and a show/hide toggle
// for secure fields. Put forms inside KeyboardSafe so the keyboard never covers
// the field being typed in. Inside a bottom sheet pass
// inputComponent={BottomSheetTextInput}, so the sheet rises with the keyboard.
import React, { forwardRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../theme/ThemeContext';
import { radius, space, type } from '../../theme/tokens';
import AppText from './AppText';

const TextField = forwardRef(function TextField({
  label, value, onChangeText, placeholder, helper, error, required = false, icon, secure = false,
  multiline = false, maxLength, editable = true, style, inputStyle, onFocus, onBlur,
  inputComponent: Input = TextInput, ...rest
}, ref) {
  const DS = useTheme().colors;
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  const borderColor = error ? DS.dangerTxt : focused ? DS.lime : DS.border;
  return (
    <View style={[{ gap: space.xs + 2 }, style]}>
      {!!label && (
        <AppText variant="footnote" weight="700" tone="secondary">
          {label}{required ? <AppText variant="footnote" tone="danger"> *</AppText> : null}
        </AppText>
      )}
      <View style={{
        minHeight: multiline ? 96 : 48, borderRadius: radius.md, borderWidth: focused || error ? 1.5 : 1, borderColor,
        backgroundColor: editable ? DS.surfaceHigh : DS.surface, paddingHorizontal: space.md,
        flexDirection: 'row', alignItems: multiline ? 'flex-start' : 'center', gap: space.sm,
      }}>
        {!!icon && <Icon name={icon} size={18} color={focused ? DS.lime : DS.textMuted} style={multiline ? { marginTop: space.md } : null} />}
        <Input
          ref={ref}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={DS.textMuted}
          secureTextEntry={secure && hidden}
          multiline={multiline}
          maxLength={maxLength}
          editable={editable}
          onFocus={(e) => { setFocused(true); onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); onBlur?.(e); }}
          maxFontSizeMultiplier={type.body.maxScale}
          accessibilityLabel={label || placeholder}
          accessibilityHint={error || helper}
          style={[{
            flex: 1, color: DS.textPrimary, fontSize: type.body.fontSize,
            paddingVertical: multiline ? space.md : 0, minHeight: multiline ? 72 : undefined,
            textAlignVertical: multiline ? 'top' : 'center',
          }, inputStyle]}
          {...rest}
        />
        {secure && (
          <Pressable onPress={() => setHidden((h) => !h)} hitSlop={10} accessibilityRole="button"
            accessibilityLabel={hidden ? 'Show text' : 'Hide text'}>
            <Icon name={hidden ? 'eye-outline' : 'eye-off-outline'} size={20} color={DS.textMuted} />
          </Pressable>
        )}
      </View>
      {(!!error || !!helper || !!maxLength) && (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <AppText variant="caption" tone={error ? 'danger' : 'muted'} style={{ flex: 1 }}
            accessibilityLiveRegion={error ? 'polite' : 'none'}>
            {error || helper || ''}
          </AppText>
          {!!maxLength && <AppText variant="caption" tone="muted" tabular>{(value || '').length}/{maxLength}</AppText>}
        </View>
      )}
    </View>
  );
});

export default TextField;

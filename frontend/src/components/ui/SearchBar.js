// SearchBar — a search field with a clear button and an optional debounce.
//
//   <SearchBar value={q} onChangeText={setQ} placeholder="Search teams" />
//   <SearchBar onSearch={runQuery} debounce={300} />          fires after typing pauses
//   <SearchBar inputComponent={BottomSheetTextInput} />       inside a bottom sheet, so it rises with the keyboard
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../theme/ThemeContext';
import { radius, space, type } from '../../theme/tokens';

export default function SearchBar({
  value, onChangeText, onSearch, debounce = 0, placeholder = 'Search', autoFocus = false, style,
  inputComponent: Input = TextInput, ...rest
}) {
  const DS = useTheme().colors;
  const [text, setText] = useState(value ?? '');
  const timer = useRef(null);
  useEffect(() => { if (value !== undefined) setText(value); }, [value]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const change = (t) => {
    setText(t);
    onChangeText?.(t);
    if (!onSearch) return;
    clearTimeout(timer.current);
    if (debounce > 0) timer.current = setTimeout(() => onSearch(t.trim()), debounce);
    else onSearch(t.trim());
  };

  return (
    <View style={[{
      height: 44, borderRadius: radius.full, paddingHorizontal: space.md, flexDirection: 'row', alignItems: 'center', gap: space.sm,
      backgroundColor: DS.surfaceHigh, borderWidth: DS.mode === 'sunlight' ? 1.5 : 0, borderColor: DS.border,
    }, style]}>
      <Icon name="magnify" size={20} color={DS.textMuted} />
      <Input
        value={text}
        onChangeText={change}
        placeholder={placeholder}
        placeholderTextColor={DS.textMuted}
        autoFocus={autoFocus}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        onSubmitEditing={() => onSearch?.(text.trim())}
        maxFontSizeMultiplier={type.body.maxScale}
        style={{ flex: 1, color: DS.textPrimary, fontSize: type.body.fontSize, paddingVertical: 0 }}
        accessibilityLabel={placeholder}
        {...rest}
      />
      {!!text && (
        <Pressable onPress={() => change('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search">
          <Icon name="close-circle" size={18} color={DS.textMuted} />
        </Pressable>
      )}
    </View>
  );
}

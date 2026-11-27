module.exports = {
  presets: ['module:@react-native/babel-preset'],
  // The worklets plugin MUST be listed last — it rewrites worklets and relies on
  // every other transform having already run. (Reanimated 4 moved it out of
  // react-native-reanimated/plugin into react-native-worklets.)
  plugins: ['react-native-worklets/plugin'],
};

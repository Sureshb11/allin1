// Where your past stats are. Only "Upload scorecards" is built; the other two
// read "Later" and do nothing (they had chevrons and opened an alert()).
import React from 'react';
import { haptic } from '../utils/haptics';
import StepLayout from './historicalStats/StepLayout';
import Choice from './historicalStats/Choice';

export default function HistoricalStatsSourceScreen({ navigation, route }) {
  const sport = route.params?.sport;

  // Skip finishes the flow. It used to go back, which from onboarding landed on
  // the yes/no question you'd just answered; from Profile, back is right.
  const skip = () => {
    const onboarding = navigation.getState()?.routes?.some((r) => r.name === 'HistoricalStatsQuestion');
    if (onboarding) navigation.reset({ index: 0, routes: [{ name: 'MainApp', params: { sport } }] });
    else navigation.goBack();
  };

  return (
    <StepLayout step={0} onSkip={skip} title="Where are your stats?"
      subtitle="Choose how to bring your history into Local Legends.">
      <Choice primary icon="camera-plus" title="Upload scorecards"
        blurb="Screenshots of your stats from another app. We check them and add them to your profile."
        onPress={() => { haptic.tick(); navigation.navigate('HistoricalStatsUpload', { sport }); }} />
      <Choice soon icon="link-variant" title="Connect another app" blurb="Sync straight from another scoring app." />
      <Choice soon icon="pencil-outline" title="Enter them yourself" blurb="Type in your career totals." />
    </StepLayout>
  );
}

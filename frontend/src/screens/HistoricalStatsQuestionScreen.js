// Asked once on the way into a sport (PlayerSetup → here): bring past stats in,
// or start fresh. Skippable by design — starting fresh is one tap.
import React from 'react';
import { haptic } from '../utils/haptics';
import { sportMeta } from '../sports';
import StepLayout from './historicalStats/StepLayout';
import Choice from './historicalStats/Choice';

export default function HistoricalStatsQuestionScreen({ navigation, route }) {
  const sport = route.params?.sport;
  // It said "cricket stats" whatever the sport.
  const sportName = (sport?.name || sportMeta(sport?.id || 'cricket').name || 'cricket').toLowerCase();

  return (
    <StepLayout title={`Do you have past ${sportName} stats?`}
      subtitle="Local Legends is better when your history comes with you.">
      <Choice primary icon="database-import" title="Yes, I have stats to import"
        blurb="Bring in your past matches, runs and wickets."
        onPress={() => { haptic.tick(); navigation.navigate('HistoricalStatsSource', { sport }); }} />
      <Choice icon="flag-outline" title="No, I'll start fresh"
        blurb="Build your Local Legends stats from your next match."
        onPress={() => { haptic.tick(); navigation.reset({ index: 0, routes: [{ name: 'MainApp', params: { sport } }] }); }} />
    </StepLayout>
  );
}

// CreateSheet — the app's one create action, opened by the dock's centre button
// (the cricket ball, or "+" in other sports) on every tab.
//
//   Start a match   (first and biggest — it's what the button did on its own)
//   Schedule · Tournament · Team · Club · Post
//
// Each choice goes to the screen that already does the job; this sheet only
// routes. Start / Schedule / Tournament / Team / Club are pushed on the tab you're on,
// so closing them puts you back where you were. A post is written in the feed's
// own composer, so Post goes to the feed and opens it there.
import React, { forwardRef } from 'react';
import { View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme } from '../theme/ThemeContext';
import { space, radius } from '../theme/tokens';
import { AppText, Card, Sheet } from './ui';

const Tile = ({ icon, title, sub, onPress, DS }) => (
  // The grid cell is this outer View: a pressable Card wraps itself in a scale
  // layer, so flex sizing set on the Card wouldn't reach the row.
  <View style={{ flexBasis: '47%', flexGrow: 1 }}>
  <Card level={1} onPress={onPress} accessibilityLabel={`${title}. ${sub}`}>
    <View style={{ width: 40, height: 40, borderRadius: radius.md, backgroundColor: DS.tintAccent,
      alignItems: 'center', justifyContent: 'center', marginBottom: space.md }}>
      <Icon name={icon} size={22} color={DS.lime} />
    </View>
    <AppText variant="subhead" weight="800">{title}</AppText>
    <AppText variant="caption" weight="400" tone="muted" numberOfLines={2} style={{ marginTop: space.xxs }}>{sub}</AppText>
  </Card>
  </View>
);

const CreateSheet = forwardRef(function CreateSheet({ onPick, sportIcon = 'cricket', sportName = 'Cricket', individual = false }, ref) {
  const DS = useTheme().colors;
  const pick = (what) => { ref?.current?.dismiss(); onPick?.(what); };
  const noun = String(sportName || 'Cricket').replace(/^My\s+/i, '').toLowerCase();

  return (
    <Sheet ref={ref} title="Create" subtitle={`Something new in ${noun}`}>
      <View style={{ paddingHorizontal: space.xl, gap: space.md }}>
        <Card level={2} onPress={() => pick('match')} accessibilityLabel="Start a match. Toss and score now"
          style={{ backgroundColor: DS.lime, borderColor: DS.lime }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
            <View style={{ width: 52, height: 52, borderRadius: radius.lg, backgroundColor: DS.onLime,
              alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={sportIcon} size={28} color={DS.lime} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="headline" color={DS.onLime}>Start a match</AppText>
              <AppText variant="footnote" color={DS.onLime} style={{ opacity: 0.8, marginTop: space.xxs }}>Toss and score now</AppText>
            </View>
            <Icon name="chevron-right" size={26} color={DS.onLime} />
          </View>
        </Card>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
          <Tile DS={DS} icon="calendar-clock" title="Schedule" sub="A match for later" onPress={() => pick('schedule')} />
          <Tile DS={DS} icon="trophy-outline" title="Tournament" sub="Fixtures, table, prizes" onPress={() => pick('tournament')} />
          {!individual && <Tile DS={DS} icon="account-group-outline" title="Team" sub="Name and squad" onPress={() => pick('team')} />}
          <Tile DS={DS} icon="shield-home-outline" title="Club" sub="Members and teams" onPress={() => pick('club')} />
          <Tile DS={DS} icon="pencil-outline" title="Post" sub="Share with your circle" onPress={() => pick('post')} />
        </View>
      </View>
    </Sheet>
  );
});

export default CreateSheet;

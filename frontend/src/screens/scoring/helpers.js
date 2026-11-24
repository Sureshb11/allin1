// ScoringScreen's module-level constants, shared with its extracted pieces.
import { Dimensions } from 'react-native';
import { overRuns } from '../../utils/runOutEngine';

export const { width } = Dimensions.get('window');

// Team runs off an over, read back from its chip labels (incl. extras). Display
// only — the server computes its own over totals. Shared by the THIS OVER tally
// and the over-complete sheet so the two can't disagree. Lives with the notation
// it parses (runOutEngine's ballChip), so the two can't drift apart.
export const runsInOver = overRuns;

// Does a squad role mark this player as the wicket-keeper? The role string is
// free text across the app and the seeds ('Wicket-keeper', 'Wicketkeeper',
// 'Keeper', 'WK'), so match loosely rather than on one exact spelling.
export const isKeeperRole = (role) => {
  const r = String(role || '').trim();
  return /keep/i.test(r) || /^wk$/i.test(r);
};

// Remembered per device: a scorer who scores in the sun scores in the sun again.
export const SUN_KEY = 'cricket.sunlightScoring';

export const GRID_BTN = (width - 48) / 3;

// The extras row computes to about 37pt tall — under the 44pt a thumb wants —
// and this screen does not scroll, so the space to grow into does not exist:
// taller buttons here would come straight out of the runs grid, which is hit far
// more often. hitSlop buys the missing height in the touch layer instead, where
// it costs no pixels. Vertical only; horizontally these are already wide, and
// spreading sideways would overlap the neighbouring button's slop.
export const EXTRA_HIT = { top: 6, bottom: 6, left: 0, right: 0 };

// How far the phone's text size may grow text on the scoring surface. The
// screen doesn't scroll and every pixel is a button, so the score and the run
// numbers stay put, labels grow a little, and the crease rows a little more.
// Sheets aren't capped: they scroll.
export const CAP = { fixed: 1, label: 1.1, row: 1.15 };

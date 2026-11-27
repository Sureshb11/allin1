import { createNavigationContainerRef } from '@react-navigation/native';
import { getSelectedSport } from './selectedSport';

// Where a tapped notification should land.
//
// The server has always attached a deep-link payload to every push —
// `tournamentId`, `matchId`, `chatId`, `listingId` — and nothing on this side
// read it, so every notification opened the app on whatever screen it was last
// on. This is the missing half.
//
// The mapping is deliberately narrow: a key the server actually sends, to a
// route that actually exists. An unrecognised payload falls through to the
// notification list, which is a truthful destination — it's where the thing
// they tapped is written down — rather than a guess.
export const navigationRef = createNavigationContainerRef();

export function routeForNotification(data = {}) {
  if (data.tournamentId) return ['TournamentDetail', { tournamentId: data.tournamentId }];
  if (data.matchId)      return ['Scorecard', { matchId: data.matchId }];
  if (data.chatId)       return ['Chat', { chatId: data.chatId, chatName: data.chatName || 'Chat' }];
  // Team join requests and approvals both carry the team.
  if (data.teamId)       return ['TeamProfile', { teamId: data.teamId }];
  // A new follower. The in-app list already opened the person who followed you;
  // tapping the same notification from the tray landed on the list instead, so
  // one notification had two destinations depending on where you tapped it.
  // Unclaimed followers carry no playerId and still fall through.
  if (data.playerId)     return ['PlayerProfile', { playerId: data.playerId }];
  // Ground bookings: the owner lands on their bookings, the booker on the ground.
  if (data.screen === 'OwnerBookings') return ['OwnerBookings', undefined];
  if (data.screen === 'MyBookings')    return ['MyBookings', undefined];
  if (data.groundId)     return ['GroundDetail', { id: data.groundId }];
  return ['Notification', undefined];
}

export function openFromNotification(data) {
  if (!navigationRef.isReady()) return false;
  const [screen, params] = routeForNotification(data);
  // React Navigation 7 no longer hands a navigate() from the root to a nested
  // navigator, so name the whole path: MainApp → the tab you're on → screen,
  // pushed onto that tab's stack (every tab has the same screens). `merge`
  // keeps MainApp's `sport` and the tab's own params instead of replacing them.
  const root = navigationRef.getRootState();
  const top = root?.routes?.[root.index ?? 0];
  if (top?.name !== 'MainApp') return false;
  const tab = top.state?.routes?.[top.state.index ?? 0]?.name || 'HomeTab';
  try {
    navigationRef.navigate('MainApp', { screen: tab, merge: true, params: { screen, params } }, { merge: true });
    return true;
  } catch {
    return false;
  }
}

// ── Shared links ──────────────────────────────────────────────────────────────
// locallegends://match/<id> from a shared scorecard page. Same destinations as
// a notification, but a link can arrive before the user is anywhere a scorecard
// can open: on the sport picker of a cold start, or signed out. Those cases
// park the link and the main app opens it the moment it mounts.
let pendingLink = null;

export function openFromLink(data) {
  if (!data) return;
  const root = navigationRef.isReady() ? navigationRef.getRootState() : null;
  const top = root?.routes?.[root.index ?? 0]?.name;
  if (top === 'MainApp') { openFromNotification(data); return; }
  pendingLink = data;
  // Signed in and sitting on the Arena picker with a sport already chosen
  // before: go straight in. No saved sport (first launch) or signed out → the
  // link waits until they get there themselves.
  const sport = getSelectedSport().sport;
  if (top === 'SportPicker' && sport?.id && sport.id !== 'rummy') {
    navigationRef.reset({ index: 0, routes: [{ name: 'MainApp', params: { sport } }] });
  }
}

/** The link parked by openFromLink, once. MainApp calls this on mount. */
export function takePendingLink() {
  const d = pendingLink;
  pendingLink = null;
  return d;
}

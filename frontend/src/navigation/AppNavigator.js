import React, { useEffect } from 'react';
import { takePendingLink, openFromNotification } from '../utils/notificationRoute';
import { Image } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useCurrentUser } from '../utils/currentUser';
import {createBottomTabNavigator} from '@react-navigation/bottom-tabs';
import {createStackNavigator} from '@react-navigation/stack';
import {getFocusedRouteNameFromRoute} from '@react-navigation/native';
import { useTheme } from '../theme/ThemeContext';
import { TabBarVisibilityProvider, AutoHideTabBar } from '../components/AutoHideTabBar';
import GlassDock from '../components/GlassDock';
import { getSport } from '../sports';

import HomeScreen from '../screens/HomeScreen';
import FeedScreen from '../components/FeedShared';
import MatchStatsScreen from '../screens/MatchStatsScreen';
import FindPlayersScreen from '../screens/FindPlayersScreen';
import MySportsScreen from '../screens/MySportsScreen';
import ScoringScreen from '../screens/ScoringScreen';
import GoLiveScreen from '../screens/GoLiveScreen';
import UiKitScreen from '../screens/UiKitScreen';
import TeamManagementScreen from '../screens/TeamManagementScreen';
import NewsFeedScreen from '../screens/NewsFeedScreen';
import StatisticsScreen from '../screens/StatisticsScreen';
import TournamentScreen from '../screens/TournamentScreen';
import GroundBookingScreen from '../screens/GroundBookingScreen';
import PremiumScreen from '../screens/PremiumScreen';
import ChatScreen from '../screens/ChatScreen';
import VideoAnalysisScreen from '../screens/VideoAnalysisScreen';
import QuizScreen from '../screens/QuizScreen';
import ProfileScreen from '../screens/ProfileScreen';
import MarketPlaceScreen from '../screens/MarketPlaceScreen';
import BadgeDetailScreen from '../screens/BadgeDetailScreen';
import PlayerProfileScreen from '../screens/PlayerProfileScreen';
import NotificationScreen from '../screens/NotificationScreen';
import StartMatchScreen from '../screens/StartMatchScreen';
import MyCricketScreen from '../screens/MyCricketScreen';
import MyPerformanceScreen from '../screens/MyPerformanceScreen';
import TossLineupScreen from '../screens/TossLineupScreen';
import MatchSetupScreen from '../screens/MatchSetupScreen';
import SportScoringScreen from '../screens/SportScoringScreen';
import MyMatchesScreen from '../screens/MyMatchesScreen';
import ScorecardScreen from '../screens/ScorecardScreen';
import BallLabScreen from '../screens/BallLabScreen';
import ClubProfileScreen from '../screens/ClubProfileScreen';
import EditPlayerProfileScreen from '../screens/EditPlayerProfileScreen';
import EditTeamProfileScreen from '../screens/EditTeamProfileScreen';
import TeamProfileScreen from '../screens/TeamProfileScreen';
import TeamStatLeaderboardScreen from '../screens/TeamStatLeaderboardScreen';
import ScorerBoardScreen from '../screens/ScorerBoardScreen';
import PayoutSetupScreen from '../screens/PayoutSetupScreen';
import OwnerBookingsScreen from '../screens/OwnerBookingsScreen';
import MyBookingsScreen from '../screens/MyBookingsScreen';
import CreateProductScreen from '../screens/CreateProductScreen';
import ProductDetailScreen from '../screens/ProductDetailScreen';
import TournamentsScreen from '../screens/TournamentsScreen';
import LookingForScreen from '../screens/LookingForScreen';
import ChatsScreen from '../screens/ChatsScreen';
import CoachingScreen from '../screens/CoachingScreen';
import UmpireScreen from '../screens/UmpireScreen';
import TournamentDetailScreen from '../screens/TournamentDetailScreen';
import MatchInsightsScreen from '../screens/MatchInsightsScreen';
import PlaceholderScreen from '../screens/PlaceholderScreen';
import PavilionScreen from '../screens/PavilionScreen';
import PostsListScreen from '../screens/PostsListScreen';
import FollowListScreen from '../screens/FollowListScreen';
import GroundDetailScreen from '../screens/GroundDetailScreen';
import { NavScreenHeader } from '../components/ScreenHeader';

const Tab = createBottomTabNavigator();
const Stack = createStackNavigator();

const HomeStack = ({ route: stackRoute, initialRouteName }) => {
  const DS = useTheme().colors;
  // Cricket gets its signature feed; other sports land on the (sport-aware)
  // dashboard, since the feed is cricket-specific.
  const sportId = stackRoute?.params?.initialSport?.id || 'cricket';
  // The Home tab is the FEED (cover-flow match rail + social posts); the
  // dashboard (Matches / Teams / Tournaments) is the My-Sport tab and lives on
  // "Home". Phase 5 briefly merged the two into HomeScreen, which made the two
  // tabs render the same screen. FeedScreen is sport-aware, so every sport
  // shares it.
  const feedForSport = 'Feed';
  const initial = initialRouteName || feedForSport;
  return (
  <Stack.Navigator
    initialRouteName={initial}
    // Every screen that shows a stack header gets the shared ScreenHeader, so
    // the 15 native-header screens match the custom ones (title size, back
    // arrow, safe-area spacing) instead of the platform default.
    screenOptions={{ header: (props) => <NavScreenHeader {...props} /> }}>
    {/* Match stats (score / period breakdown / cards / corners) for event sports */}
    <Stack.Screen
      name="MatchStats"
      component={MatchStatsScreen}
      options={{ headerShown: false }}
    />
    <Stack.Screen
      name="Feed"
      component={FeedScreen}
      options={{ headerShown: false }}
    />
    <Stack.Screen
      name="Home"
      component={HomeScreen}
      options={{ headerShown: false }}
      initialParams={{
        initialSport:  stackRoute?.params?.initialSport,
        initialFormat: stackRoute?.params?.initialFormat,
      }}
    />
    <Stack.Screen
      name="StartMatch"
      component={StartMatchScreen}
      options={{
        headerShown: false,
        presentation: 'transparentModal',
        cardStyle: { backgroundColor: 'transparent' }
      }}
    />
    <Stack.Screen
      name="TossLineup"
      component={TossLineupScreen}
      options={{ headerShown: false }}
    />
    {/* Non-cricket pre-match setup: coin toss + squads (cricket uses TossLineup). */}
    <Stack.Screen
      name="MatchSetup"
      component={MatchSetupScreen}
      options={{ headerShown: false }}
    />
    <Stack.Screen 
      name="MyCricket" 
      component={MyCricketScreen}
      options={{
        title: 'My Cricket',
        headerStyle: {backgroundColor: DS.surfaceLow},
        headerTitleStyle: {color: DS.textPrimary},
        headerTintColor: DS.textPrimary,
      }}
    />
    <Stack.Screen 
      name="MyMatches" 
      component={MyMatchesScreen}
      options={{
        title: 'My Matches',
        headerStyle: {backgroundColor: DS.surfaceLow},
        headerTitleStyle: {color: DS.textPrimary},
        headerTintColor: DS.textPrimary,
      }}
    />
    <Stack.Screen 
      name="MyPerformance" 
      component={MyPerformanceScreen}
      options={{
        title: 'My Performance',
        headerStyle: {backgroundColor: DS.surfaceLow},
        headerTitleStyle: {color: DS.textPrimary},
        headerTintColor: DS.textPrimary,
      }}
    />
    <Stack.Screen
      name="Scoring"
      component={ScoringScreen}
      options={{ headerShown: false }}
    />
    {/* Design-system preview (dev builds only): every primitive in every theme. */}
    {__DEV__ && <Stack.Screen name="UiKit" component={UiKitScreen} options={{ headerShown: false }} />}
    {/* Phone camera + encoder: streams the match to the scorer's own channel. */}
    <Stack.Screen
      name="GoLive"
      component={GoLiveScreen}
      options={{ headerShown: false, gestureEnabled: false }}
    />
    <Stack.Screen
      name="SportScoring"
      component={SportScoringScreen}
      options={{ headerShown: false }}
    />
    <Stack.Screen 
      name="TeamManagement" 
      component={TeamManagementScreen}
      options={{
        title: 'Team Management',
        headerStyle: {backgroundColor: DS.surfaceLow},
        headerTitleStyle: {color: DS.textPrimary},
      }}
    />
    <Stack.Screen 
      name="NewsFeed" 
      component={NewsFeedScreen}
      options={{
        title: 'Cricket News',
        headerStyle: {backgroundColor: DS.surfaceLow},
        headerTitleStyle: {color: DS.textPrimary},
      }}
    />
    <Stack.Screen 
      name="Statistics" 
      component={StatisticsScreen}
      options={{
        title: 'Statistics',
        headerStyle: {backgroundColor: DS.surfaceLow},
        headerTitleStyle: {color: DS.textPrimary},
      }}
    />
    <Stack.Screen
      name="Tournaments"
      component={TournamentsScreen}
      options={{
        title: 'Tournaments',
        headerStyle: {backgroundColor: DS.surfaceLow},
        headerTitleStyle: {color: DS.textPrimary},
        headerTintColor: DS.textPrimary,
      }}
    />
    <Stack.Screen
      name="CreateTournament"
      component={TournamentScreen}
      options={{
        headerShown: false,
        presentation: 'transparentModal',
        cardStyle: { backgroundColor: 'transparent' }
      }}
    />
    <Stack.Screen
      name="GroundBooking"
      component={GroundBookingScreen}
      options={{
        title: 'Ground Booking',
        headerStyle: {backgroundColor: DS.surfaceLow},
        headerTitleStyle: {color: DS.textPrimary},
      }}
    />
    <Stack.Screen 
      name="Premium" 
      component={PremiumScreen}
      options={{
        title: 'Premium',
        headerStyle: {backgroundColor: DS.surfaceLow},
        headerTitleStyle: {color: DS.textPrimary},
      }}
    />
    <Stack.Screen 
      name="Chat" 
      component={ChatScreen}
      options={{
        title: 'Team Chat',
        headerStyle: {backgroundColor: DS.surfaceLow},
        headerTitleStyle: {color: DS.textPrimary},
      }}
    />
    <Stack.Screen 
      name="VideoAnalysis" 
      component={VideoAnalysisScreen}
      options={{
        title: 'Video Analysis',
        headerStyle: {backgroundColor: DS.surfaceLow},
        headerTitleStyle: {color: DS.textPrimary},
      }}
    />
    <Stack.Screen 
      name="Quiz" 
      component={QuizScreen}
      options={{
        title: 'Daily Quiz',
        headerStyle: {backgroundColor: DS.surfaceLow},
        headerTitleStyle: {color: DS.textPrimary},
      }}
    />
    <Stack.Screen 
      name="Profile" 
      component={ProfileScreen}
      options={{
        title: 'Profile',
        headerStyle: {backgroundColor: DS.surfaceLow},
        headerTitleStyle: {color: DS.textPrimary},
      }}
    />
    <Stack.Screen 
      name="MarketPlace" 
      component={MarketPlaceScreen}
      options={{
        title: 'Marketplace',
        headerStyle: {backgroundColor: DS.surfaceLow},
        headerTitleStyle: {color: DS.textPrimary},
      }}
    />
    <Stack.Screen 
      name="BadgeDetail" 
      component={BadgeDetailScreen}
      options={{
        title: 'Badges',
        headerStyle: {backgroundColor: DS.surfaceLow},
        headerTitleStyle: {color: DS.textPrimary},
      }}
    />
    <Stack.Screen 
      name="Notification" 
      component={NotificationScreen}
      options={{
        title: 'Notifications',
        headerStyle: {backgroundColor: DS.surfaceLow},
        headerTitleStyle: {color: DS.textPrimary},
      }}
    />
    {/* Live Telecast — the spectator's watch screen (video + live score). */}
    <Stack.Screen
      name="Scorecard"
      component={ScorecardScreen}
      options={{
        title: 'Scorecard',
        headerStyle: {backgroundColor: DS.surfaceLow},
        headerTitleStyle: {color: DS.textPrimary},
        headerTintColor: DS.textPrimary,
      }}
    />
    {/* Dev workbench for the signature cricket ball (long-press the feed logo) */}
    <Stack.Screen
      name="BallLab"
      component={BallLabScreen}
      options={{ headerShown: false }}
    />
    <Stack.Screen 
      name="ClubProfile" 
      component={ClubProfileScreen}
      options={{
        title: 'Club Profile',
        headerStyle: {backgroundColor: DS.surfaceLow},
        headerTitleStyle: {color: DS.textPrimary},
        headerTintColor: DS.textPrimary,
      }}
    />
    <Stack.Screen 
      name="EditPlayerProfile" 
      component={EditPlayerProfileScreen}
      options={{
        title: 'Edit Player Profile',
        headerStyle: {backgroundColor: DS.surfaceLow},
        headerTitleStyle: {color: DS.textPrimary},
        headerTintColor: DS.textPrimary,
      }}
    />
    <Stack.Screen
      name="EditTeamProfile"
      component={EditTeamProfileScreen}
      options={{
        title: 'Edit Team Profile',
        headerStyle: {backgroundColor: DS.surfaceLow},
        headerTitleStyle: {color: DS.textPrimary},
        headerTintColor: DS.textPrimary,
      }}
    />
    <Stack.Screen
      name="TeamProfile"
      component={TeamProfileScreen}
      options={{
        title: 'Team Profile',
        headerStyle: {backgroundColor: DS.surfaceLow},
        headerTitleStyle: {color: DS.textPrimary},
        headerTintColor: DS.textPrimary,
      }}
    />
    <Stack.Screen
      name="TeamStatLeaderboard"
      component={TeamStatLeaderboardScreen}
      options={{
        title: 'Leaderboard',
        headerShown: false,
      }}
    />
    <Stack.Screen 
      name="CreateProduct" 
      component={CreateProductScreen}
      options={{
        title: 'Create Post',
        headerStyle: {backgroundColor: DS.surfaceLow},
        headerTitleStyle: {color: DS.textPrimary},
        headerTintColor: DS.textPrimary,
      }}
    />
    <Stack.Screen 
      name="MarketPlacePostDetail" 
      component={ProductDetailScreen}
      options={{
        title: 'Product Details',
        headerStyle: {backgroundColor: DS.surfaceLow},
        headerTitleStyle: {color: DS.textPrimary},
        headerTintColor: DS.textPrimary,
      }}
    />
    <Stack.Screen
      name="FindPlayers"
      component={FindPlayersScreen}
      options={{ headerShown: false }}
    />
    <Stack.Screen
      name="MySports"
      component={MySportsScreen}
      options={{ headerShown: false }}
    />
    <Stack.Screen name="LookingFor" component={LookingForScreen} options={{ headerShown: false }} />
    <Stack.Screen name="Chats" component={ChatsScreen} options={{ headerShown: false }} />
    <Stack.Screen name="Coaching" component={CoachingScreen} options={{ headerShown: false }} />
    <Stack.Screen name="Umpires" component={UmpireScreen} options={{ headerShown: false }} />
    <Stack.Screen name="ScorerBoard" component={ScorerBoardScreen} options={{ headerShown: true, headerTitle: 'Scorer board' }} />
    <Stack.Screen name="PayoutSetup" component={PayoutSetupScreen} options={{ headerShown: true, headerTitle: 'Receive payments' }} />
    <Stack.Screen name="OwnerBookings" component={OwnerBookingsScreen} options={{ headerShown: true, headerTitle: 'Bookings received' }} />
    <Stack.Screen name="MyBookings" component={MyBookingsScreen} options={{ headerShown: true, headerTitle: 'My bookings' }} />
    <Stack.Screen name="TournamentDetail" component={TournamentDetailScreen} options={{ headerShown: false }} />
    <Stack.Screen name="GroundDetail" component={GroundDetailScreen} options={{ headerShown: false }} />
    <Stack.Screen name="MatchInsights" component={MatchInsightsScreen} options={{ headerShown: false }} />
    <Stack.Screen name="MatchDetail" component={PlaceholderScreen} initialParams={{title: 'Match Details'}} />
    <Stack.Screen name="PlayerProfile" component={PlayerProfileScreen} initialParams={{title: 'Player Profile'}} />
    <Stack.Screen name="TeamDetail" component={PlaceholderScreen} initialParams={{title: 'Team Details'}} />
    <Stack.Screen name="HelpFAQs" component={PlaceholderScreen} initialParams={{title: 'Help & FAQs'}} />
    <Stack.Screen name="ContactUs" component={PlaceholderScreen} initialParams={{title: 'Contact Us'}} />
    <Stack.Screen name="ServicesProfile" component={PlaceholderScreen} initialParams={{title: 'Services Profile'}} />
    <Stack.Screen name="QuizResult" component={PlaceholderScreen} initialParams={{title: 'Quiz Result'}} />
    <Stack.Screen name="VideoStreaming" component={PlaceholderScreen} initialParams={{title: 'Video Streaming'}} />
    <Stack.Screen name="BadgeLeaderboardFilter" component={PlaceholderScreen} initialParams={{title: 'Badge Leaderboard'}} />
    <Stack.Screen name="Pavilion" component={PavilionScreen} options={{ headerShown: false }} />
    {/* Opened from Profile. Draws its own header, like the rest of this stack. */}
    {/* One screen, two routes — the saved set and one player's posts differ only
        in what fills them. See PostsListScreen. */}
    <Stack.Screen name="SavedPosts" component={PostsListScreen} options={{ headerShown: false }} />
    <Stack.Screen name="PlayerPosts" component={PostsListScreen} initialParams={{ mode: 'player' }} options={{ headerShown: false }} />
    <Stack.Screen name="FollowList" component={FollowListScreen} options={{ headerShown: false }} />
  </Stack.Navigator>
  );
};

// "My Cricket" tab — same stack, opens on the dashboard: Matches / Teams /
// Tournaments. That IS "Home" (HomeScreen); the Home tab shows the feed.
const MyCricketStack = (props) => <HomeStack {...props} initialRouteName="Home" />;

// "Pavilion" tab - same stack, opens on Pavilion screen
const PavilionStack = (props) => <HomeStack {...props} initialRouteName="Pavilion" />;

// "Profile" tab - same stack, opens on Profile screen
const ProfileStack = (props) => <HomeStack {...props} initialRouteName="Profile" />;



const AppNavigator = ({ route: appRoute }) => {
  const DS = useTheme().colors;
  const me = useCurrentUser();   // current user → profile-tab avatar

  // A shared link that arrived before the main app was up (cold start on the
  // sport picker, or before sign-in) opens now. A beat's delay so the tab
  // stacks have mounted and can take the navigate.
  useEffect(() => {
    const link = takePendingLink();
    if (!link) return undefined;
    const t = setTimeout(() => openFromNotification(link), 350);
    return () => clearTimeout(t);
  }, []);


  // sport passed from the Arena picker via navigation.reset('MainApp', { sport })
  const initialSport  = appRoute?.params?.sport  || null;
  const initialFormat = appRoute?.params?.format || null;

  // "My Cricket" tab adapts to the active sport (label + icon). Keep the label
  // short so it doesn't crowd the 3-tab bar (drop "& Shooting"/"& Billiards", etc.).
  const SHORT = { 'Archery & Shooting': 'Archery', 'Bowling & Billiards': 'Bowling', 'Skateboarding': 'Skating' };
  const fullName  = initialSport?.name || 'Cricket';
  const sportName = SHORT[fullName] || fullName;
  const sportIcon = initialSport?.icon || 'cricket';
  // "Pavilion" is cricket's clubhouse — other sports get their own word.
  const pavilionLabel = getSport(initialSport?.id || 'cricket')?.pavilionLabel || 'Pavilion';

  return (
    <TabBarVisibilityProvider>
    <Tab.Navigator
      // The GlassDock (floating capsule + signature cricket ball) replaces the
      // old bottom tab bar, inside the same auto-hide shell so scroll-hide and
      // clearance keep working. It hides itself on full-screen scoring routes.
      tabBar={(props) => (
        <AutoHideTabBar {...props} render={(p) => (
          <GlassDock {...p} sportIcon={sportIcon} sportName={sportName} pavilionLabel={pavilionLabel}
            sportId={initialSport?.id || 'cricket'}
            homeRoute="Feed" />
        )} />
      )}
      screenOptions={{ headerShown: false }}
    >
      <Tab.Screen
        name="HomeTab"
        component={HomeStack}
        initialParams={{ initialSport, initialFormat }}
      />
      <Tab.Screen
        name="MyCricketTab"
        component={MyCricketStack}
        initialParams={{ initialSport, initialFormat }}
      />
      <Tab.Screen
        name="PavilionTab"
        component={PavilionStack}
        initialParams={{ initialSport, initialFormat }}
      />
      <Tab.Screen
        name="ProfileTab"
        component={ProfileStack}
        initialParams={{ initialSport, initialFormat }}
      />
    </Tab.Navigator>
    </TabBarVisibilityProvider>
  );
};

export default AppNavigator;

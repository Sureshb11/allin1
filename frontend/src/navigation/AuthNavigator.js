import React from 'react';
import {createStackNavigator} from '@react-navigation/stack';

import LoginScreen from '../screens/LoginScreen';
import { useTheme } from '../theme/ThemeContext';

const Stack = createStackNavigator();

const AuthNavigator = () => {
  const { colors } = useTheme();
  return (
    <Stack.Navigator 
      screenOptions={{ 
        headerShown: false,
        cardStyle: { backgroundColor: colors.bg }
      }}
    >
      {/* Phone + OTP on Login creates the account as well as signing in. The
          separate SignUp → MobileVerification screens were unreachable (nothing
          navigated to SignUp) and are gone. */}
      <Stack.Screen name="Login" component={LoginScreen} />
    </Stack.Navigator>
  );
};

export default AuthNavigator;

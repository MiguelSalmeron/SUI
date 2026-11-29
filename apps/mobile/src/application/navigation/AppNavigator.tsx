import { PlanningSettingsScreen } from '@/features/planning/public';
import { useEffect, useMemo, type ReactElement } from 'react';
import { Platform, View } from 'react-native';
import {
  NavigationContainer,
  DefaultTheme,
  DarkTheme,
  useIsFocused,
  useNavigation,
  useNavigationContainerRef,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import {
  ForgotPasswordScreen,
  LoginScreen,
  MergeDataScreen,
  ProfileSetupScreen,
  RegisterScreen,
} from '@/features/auth/public';
import { ChatScreen } from '@/features/chat/public';
import { CelebrationToast, SummaryScreen } from '@/features/home/public';
import { PomodoroScreen } from '@/features/pomodoro/public';
import { useIntroStore, WelcomeScreen } from '@/features/onboarding/public';
import { ConnectionsScreen, SettingsScreen } from '@/features/settings/public';
import { AccountabilitySettingsScreen } from '@/features/accountability/public';
import { useAppTheme } from '@/shared/theme/theme';
import { TabNavigator } from './TabNavigator';
import { allowsWebRoute, suiLinking, takeWebDestination } from './linking';
import type { RootStackNavigationProp, RootStackParamList } from '@/shared/navigation/types';
import { useI18n } from '@/shared/i18n/i18n';
import { PRODUCT_CONFIG } from '@/shared/config/product';

const Stack = createNativeStackNavigator<RootStackParamList>();

const WebRouteGate = ({ name, children }: { name: string; children: ReactElement }) => {
  const allowed = useIntroStore((intro) => allowsWebRoute(name, intro));
  const complete = useIntroStore((intro) => intro.introComplete);
  const focused = useIsFocused();
  const navigation = useNavigation<RootStackNavigationProp>();
  useEffect(() => {
    if (!allowed && focused) {
      navigation.reset({ index: 0, routes: [{ name: complete ? 'Home' : 'Welcome' }] });
    }
  }, [allowed, complete, focused, navigation]);
  return allowed ? children : null;
};

export const AppNavigator = () => {
  const introComplete = useIntroStore((state) => state.introComplete);
  const theme = useAppTheme();
  const { t } = useI18n();
  const navigation = useNavigationContainerRef<RootStackParamList>();
  const resumeWebDestination = () => {
    if (!useIntroStore.getState().introComplete) return;
    const state = navigation.getRootState();
    if (state?.routes[state.index]?.name !== 'Home') return;
    const destination = takeWebDestination();
    if (destination) navigation.dispatch(destination);
  };

  const navTheme = useMemo(
    () => ({
      dark: theme.scheme === 'dark',
      colors: {
        ...(theme.scheme === 'dark' ? DarkTheme.colors : DefaultTheme.colors),
        primary: theme.colors.primary,
        background: theme.colors.background,
        card: theme.colors.surfaceContainer,
        text: theme.colors.onSurface,
        border: theme.colors.outlineVariant,
        notification: theme.colors.error,
      },
      fonts: theme.scheme === 'dark' ? DarkTheme.fonts : DefaultTheme.fonts,
    }),
    [theme],
  );

  const standardHeader = {
    headerShown: true,
    headerTintColor: theme.colors.primary,
    headerStyle: { backgroundColor: theme.colors.surfaceContainer },
    headerTitleStyle: { ...theme.type.titleMd, color: theme.colors.onSurface },
    headerShadowVisible: true,
  } as const;

  return (
    <NavigationContainer
      theme={navTheme}
      linking={suiLinking}
      ref={navigation}
      onReady={Platform.OS === 'web' ? resumeWebDestination : undefined}
      onStateChange={Platform.OS === 'web' ? resumeWebDestination : undefined}
    >
      {/* Aviso de celebración global: así también se ve sobre las pantallas del stack. */}
      <View style={{ flex: 1 }}>
        <Stack.Navigator
          initialRouteName={introComplete ? 'Home' : 'Welcome'}
          screenLayout={
            Platform.OS === 'web'
              ? ({ route, children }) => <WebRouteGate name={route.name}>{children}</WebRouteGate>
              : undefined
          }
          screenOptions={{
            headerShown: false,
            animation: 'slide_from_right',
            animationDuration: 280,
            contentStyle: { backgroundColor: theme.colors.background },
          }}
        >
          <Stack.Screen
            name="Welcome"
            component={WelcomeScreen}
            options={{ gestureEnabled: false, animation: 'fade' }}
          />
          <Stack.Screen name="Home" component={TabNavigator} options={{ gestureEnabled: false }} />
          <Stack.Screen name="Login" component={LoginScreen} />
          <Stack.Screen name="Register" component={RegisterScreen} />
          <Stack.Screen
            name="ProfileSetup"
            component={ProfileSetupScreen}
            options={{ gestureEnabled: false }}
          />
          <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
          <Stack.Screen
            name="MergeData"
            component={MergeDataScreen}
            options={{ gestureEnabled: false }}
          />
          <Stack.Screen
            name="Chat"
            component={ChatScreen}
            options={{
              ...standardHeader,
              title: 'Sui',
              headerBackTitle: t('nav.backHome'),
              animation: 'fade_from_bottom',
              animationDuration: 260,
            }}
          />
          <Stack.Screen
            name="Pomodoro"
            component={PomodoroScreen}
            options={{
              ...standardHeader,
              title: t('pomodoro.title'),
              headerBackTitle: t('nav.backHome'),
              animation: 'fade_from_bottom',
              animationDuration: 260,
            }}
          />
          <Stack.Screen
            name="Progress"
            component={SummaryScreen}
            options={{
              ...standardHeader,
              title: '',
              headerBackTitle: t('nav.backHome'),
              headerStyle: { backgroundColor: theme.colors.background },
              headerShadowVisible: false,
            }}
          />
          <Stack.Screen
            name="Settings"
            component={SettingsScreen}
            options={{
              ...standardHeader,
              title: t('nav.settings'),
              headerBackTitle: t('nav.backHome'),
            }}
          />
          {PRODUCT_CONFIG.adaptivePlanningEnabled ? (
            <Stack.Screen
              name="PlanningSettings"
              component={PlanningSettingsScreen}
              options={{
                ...standardHeader,
                title: t('planning.title'),
                headerBackTitle: t('nav.backSettings'),
              }}
            />
          ) : null}
          <Stack.Screen
            name="Connections"
            component={ConnectionsScreen}
            options={{
              ...standardHeader,
              title: t('settings.connections'),
              headerBackTitle: t('nav.backSettings'),
            }}
          />
          {PRODUCT_CONFIG.accountabilityEnabled ? (
            <Stack.Screen
              name="AccountabilitySettings"
              component={AccountabilitySettingsScreen}
              options={{
                ...standardHeader,
                title: t('accountability.settings.title'),
                headerBackTitle: t('nav.backSettings'),
              }}
            />
          ) : null}
        </Stack.Navigator>
        <CelebrationToast />
      </View>
    </NavigationContainer>
  );
};

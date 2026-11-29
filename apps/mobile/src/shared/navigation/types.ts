import type { NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { FocusTarget } from '@/shared/focus/focusTypes';

export type MainTabParamList = {
  Overview: undefined;
  Goals:
    | { create?: boolean; viewId?: string; editId?: string; returnTo?: keyof MainTabParamList }
    | undefined;
  Habits: { create?: boolean; editId?: string; returnTo?: keyof MainTabParamList } | undefined;
  Calendar: { today?: boolean } | undefined;
};

export type RootStackParamList = {
  Welcome: undefined;
  Home: NavigatorScreenParams<MainTabParamList> | undefined;
  Chat: { prefill?: string; focusInput?: boolean } | undefined;
  Pomodoro: { target?: FocusTarget; sessionMinutes?: number } | undefined;
  Progress: undefined;
  Settings: undefined;
  PlanningSettings: undefined;
  Login: undefined;
  Register: undefined;
  ProfileSetup: undefined;
  ForgotPassword: undefined;
  MergeData: undefined;
  Connections: undefined;
  AccountabilitySettings: undefined;
};

export type RootStackNavigationProp = NativeStackNavigationProp<RootStackParamList>;

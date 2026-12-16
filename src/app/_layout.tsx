import 'react-native-url-polyfill/auto';
import React from 'react';
import { View } from 'react-native';
import { IOS } from '@/ui/platform';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DbProvider } from '@/data/DbProvider';
import { configureNotifications } from '@/notifications/expoPort';
import { AppProvider, useApp } from '@/state/AppProvider';
import { ThemeProvider, useAppTheme } from '@/ui/theme/ThemeProvider';
import { Spinner } from '@/ui/components';
import { useDemoDeepLink } from '@/demo/deeplink';

configureNotifications();

function RootNavigator() {
  const { ready, session, profile } = useApp();
  const t = useAppTheme();
  useDemoDeepLink(ready && !!session && !!profile?.onboardingComplete);
  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: t.c.screenBg }}>
        <Spinner />
      </View>
    );
  }
  const onboarded = !!profile?.onboardingComplete;
  const target = !session ? '/sign-in' : !onboarded ? '/onboarding' : '/';
  return (
    <>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerTintColor: t.c.primary,
          headerTitleStyle: { color: t.c.ink },
          headerStyle: !IOS ? { backgroundColor: t.c.bg } : undefined,
          contentStyle: { backgroundColor: t.c.screenBg },
          headerShadowVisible: false,
        }}
      >
        <Stack.Protected guard={!session} redirectTo={target}>
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={!!session && !onboarded} redirectTo={target}>
          <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={!!session && onboarded} redirectTo={target}>
          <Stack.Screen name="(app)" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <DbProvider>
          <AppProvider>
            <RootNavigator />
          </AppProvider>
        </DbProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

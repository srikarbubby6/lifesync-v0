import 'react-native-url-polyfill/auto';
import React from 'react';
import { Platform, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SQLiteProvider } from 'expo-sqlite';
import { DATABASE_NAME, migrate } from '@/data/db';
import { configureNotifications } from '@/notifications/expoPort';
import { AppProvider, adaptDb, useApp } from '@/state/AppProvider';
import { ThemeProvider, useAppTheme } from '@/ui/theme/ThemeProvider';
import { Spinner } from '@/ui/components';

configureNotifications();

function RootNavigator() {
  const { ready, session, profile } = useApp();
  const t = useAppTheme();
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
          headerStyle: Platform.OS === 'android' ? { backgroundColor: t.c.bg } : undefined,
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
        <SQLiteProvider databaseName={DATABASE_NAME} onInit={(db) => migrate(adaptDb(db))}>
          <AppProvider>
            <RootNavigator />
          </AppProvider>
        </SQLiteProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

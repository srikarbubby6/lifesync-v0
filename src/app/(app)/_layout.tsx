/**
 * Signed-in app: three tabs (Today, Upcoming, Settings), plus screens that open over them:
 * the AI chat (pushed, with a back button), the plan sheet and the edit sheet (iOS form sheets,
 * Android full-screen dialogs, as each platform's guidelines prefer).
 */
import { IOS } from '@/ui/platform';
import { Stack } from 'expo-router';
import type { NativeStackNavigationOptions } from 'expo-router/native-stack';
import { useAppTheme } from '@/ui/theme/ThemeProvider';

export const unstable_settings = { anchor: '(tabs)' };

export default function AppLayout() {
  const t = useAppTheme();
  const ios = IOS;
  const sheet: NativeStackNavigationOptions = ios
    ? { presentation: 'formSheet', sheetAllowedDetents: [0.92], sheetGrabberVisible: true, sheetCornerRadius: 16 }
    : { presentation: 'modal' };
  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerTintColor: t.c.primary,
        headerTitleStyle: { color: t.c.ink },
        headerStyle: ios ? undefined : { backgroundColor: t.c.bg },
        contentStyle: { backgroundColor: t.c.screenBg },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Today' }} />
      <Stack.Screen name="chat" options={{ title: 'LifeSync', headerBackTitle: 'Today' }} />
      <Stack.Screen name="event/[id]" options={{ title: 'Plan', ...sheet }} />
      <Stack.Screen name="proposal-edit" options={{ title: 'Edit plan', ...sheet }} />
      <Stack.Screen name="time-zone" options={{ title: 'Time zone', ...sheet }} />
    </Stack>
  );
}

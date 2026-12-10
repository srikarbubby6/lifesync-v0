import { Platform, Pressable } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Icon } from '@/ui/components';
import { useAppTheme } from '@/ui/theme/ThemeProvider';

export const unstable_settings = { anchor: 'index' };

export default function AppLayout() {
  const t = useAppTheme();
  const router = useRouter();
  const ios = Platform.OS === 'ios';
  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerTintColor: t.c.primary,
        headerTitleStyle: { color: t.c.ink },
        headerLargeTitleStyle: { color: t.c.ink },
        headerStyle: ios ? undefined : { backgroundColor: t.c.bg },
        contentStyle: { backgroundColor: t.c.screenBg },
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          title: 'LifeSync',
          headerLargeTitle: ios,
          headerRight: () => (
            <Pressable onPress={() => router.push('/settings')} accessibilityRole="button" accessibilityLabel="Settings" hitSlop={12} style={{ padding: 6 }}>
              <Icon name="settings" size={22} color={ios ? t.c.primary : t.c.ink} />
            </Pressable>
          ),
        }}
      />
      <Stack.Screen name="event/[id]" options={{ title: 'Plan', headerBackTitle: 'Back' }} />
      <Stack.Screen name="settings" options={{ title: 'Settings', headerLargeTitle: ios }} />
      <Stack.Screen
        name="proposal-edit"
        options={{ title: 'Edit plan', presentation: ios ? 'formSheet' : 'modal', sheetAllowedDetents: ios ? [0.75, 1] : undefined, sheetGrabberVisible: ios }}
      />
    </Stack>
  );
}

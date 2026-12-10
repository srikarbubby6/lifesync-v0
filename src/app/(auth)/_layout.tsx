import { Stack } from 'expo-router';
import { useAppTheme } from '@/ui/theme/ThemeProvider';

export default function AuthLayout() {
  const t = useAppTheme();
  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerTintColor: t.c.primary,
        headerTitleStyle: { color: t.c.ink },
        headerStyle: { backgroundColor: t.c.screenBg },
        contentStyle: { backgroundColor: t.c.screenBg },
        headerTransparent: false,
      }}
    >
      <Stack.Screen name="sign-in" options={{ title: '', headerShown: false }} />
      <Stack.Screen name="verify" options={{ title: 'Enter code' }} />
    </Stack>
  );
}

/**
 * Bottom navigation.
 * iOS: HIG tab bar (49 pt + home indicator), SF Symbols, filled symbol when selected where one exists.
 * Android: Material 3 navigation bar (80 dp) with the active-indicator pill and filled Material Symbol.
 */
import React from 'react';
import { Platform } from 'react-native';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { BottomNavigation } from 'react-native-paper';
import { Icon, IconName } from '@/ui/components';
import { useAppTheme } from '@/ui/theme/ThemeProvider';

const TAB_ICON: Record<string, IconName> = { index: 'today', upcoming: 'upcoming', settings: 'settings' };

function MaterialNavigationBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const t = useAppTheme();
  return (
    <BottomNavigation.Bar
      navigationState={state}
      safeAreaInsets={insets}
      style={{ backgroundColor: t.c.surface }}
      activeColor={t.c.onPrimaryContainer}
      inactiveColor={t.c.muted}
      activeIndicatorStyle={{ backgroundColor: t.c.primaryContainer }}
      onTabPress={({ route, preventDefault }) => {
        const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
        if (event.defaultPrevented) preventDefault();
        else navigateToTab(route.key);
      }}
      renderIcon={({ route, focused, color }) => <Icon name={TAB_ICON[route.name]} size={24} color={String(color)} filled={focused} />}
      getLabelText={({ route }) => descriptors[route.key].options.title ?? route.name}
    />
  );
}

export default function TabsLayout() {
  const t = useAppTheme();
  const ios = Platform.OS === 'ios';
  return (
    <Tabs
      tabBar={ios ? undefined : (props) => <MaterialNavigationBar {...props} />}
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: t.c.primary,
        tabBarInactiveTintColor: t.c.muted,
        tabBarStyle: { backgroundColor: t.c.cardBg, borderTopColor: t.c.separator },
        tabBarLabelStyle: { fontSize: 10, fontWeight: '500' },
        tabBarIcon: ({ color, focused }) => <Icon name={TAB_ICON[route.name]} size={24} color={String(color)} filled={focused} />,
      })}
    >
      <Tabs.Screen name="index" options={{ title: 'Today' }} />
      <Tabs.Screen name="upcoming" options={{ title: 'Upcoming' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}

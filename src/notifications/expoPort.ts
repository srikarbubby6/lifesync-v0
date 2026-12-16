/** expo-notifications implementation of the reminder adapter (local notifications only). */
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { NotificationPort, PermissionState } from './port';

export const REMINDER_CHANNEL = 'reminders';

export function configureNotifications() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === 'android') {
    Notifications.setNotificationChannelAsync(REMINDER_CHANNEL, {
      name: 'Plan reminders',
      description: 'Reminders for plans you confirmed in LifeSync',
      importance: Notifications.AndroidImportance.HIGH,
    }).catch(() => undefined);
  }
}

function toState(p: Notifications.NotificationPermissionsStatus): PermissionState {
  if (p.granted) return 'granted';
  if (p.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) return 'granted';
  if (p.status === 'denied' || p.canAskAgain === false) return 'denied';
  return 'undetermined';
}

export const expoNotificationPort: NotificationPort = {
  async getPermission() {
    return toState(await Notifications.getPermissionsAsync());
  },
  async requestPermission() {
    return toState(
      await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } }),
    );
  },
  async schedule(req) {
    return Notifications.scheduleNotificationAsync({
      content: { title: req.title, body: req.body, data: req.data, sound: true },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(req.date), channelId: REMINDER_CHANNEL },
    });
  },
  async cancel(nativeId) {
    await Notifications.cancelScheduledNotificationAsync(nativeId);
  },
  async listScheduledIds() {
    const all = await Notifications.getAllScheduledNotificationsAsync();
    return all.map((n) => n.identifier);
  },
};

/** Calls back with the reminder's data when the user taps a reminder notification. */
export function onReminderTap(cb: (data: { eventId?: string; userId?: string } | undefined) => void): () => void {
  const sub = Notifications.addNotificationResponseReceivedListener((resp) => cb(resp.notification.request.content.data as { eventId?: string; userId?: string } | undefined));
  return () => sub.remove();
}

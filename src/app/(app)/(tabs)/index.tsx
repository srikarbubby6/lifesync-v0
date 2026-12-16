/**
 * Today tab (F12): today's and tomorrow's confirmed plans, and the way into the AI chat
 * ("Paste or type a plan…" or the + button). Suggestions never appear here until confirmed.
 */
import React from 'react';
import { Linking, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { addDays, formatDateLong, formatDateShort, toLocalDate } from '@/domain/time';
import { useApp } from '@/state/AppProvider';
import { useUpcoming } from '@/state/useUpcoming';
import { Fab, Icon, Notice, Section, TabScreen, Txt } from '@/ui/components';
import { PlanRow } from '@/ui/PlanRow';
import { useAppTheme } from '@/ui/theme/ThemeProvider';
import { radius, space } from '@/ui/theme/tokens';

export default function Today() {
  const app = useApp();
  const t = useAppTheme();
  const router = useRouter();
  const { events } = useUpcoming();
  const zone = app.profile!.timeZone;
  const today = toLocalDate(Date.now(), zone);
  const tomorrow = addDays(today, 1);
  const on = (d: string) => (events ?? []).filter((e) => toLocalDate(e.startInstant, e.timeZone) === d);
  const todays = on(today);
  const tomorrows = on(tomorrow);
  const later = (events ?? []).length - todays.length - tomorrows.length;
  const openChat = () => router.push('/chat');
  const dateLabel = formatDateLong(today).replace(/ \d{4}$/, '');

  return (
    <View style={{ flex: 1 }}>
      <TabScreen title="Today" subtitle={dateLabel}>
        <Pressable
          onPress={openChat}
          accessibilityRole="button"
          accessibilityLabel="Paste or type a plan"
          accessibilityHint="Opens the LifeSync chat"
          style={({ pressed }) => ({
            marginHorizontal: space.lg,
            marginTop: space.lg,
            minHeight: 48,
            paddingHorizontal: space.md,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: t.c.separator,
            backgroundColor: t.c.cardBg,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Icon name="sparkle" size={18} color={t.c.primary} />
          <Txt kind="body" color={t.c.muted} style={{ flex: 1 }}>
            Paste or type a plan…
          </Txt>
        </Pressable>

        {app.permission === 'denied' && (events ?? []).some((e) => e.reminderStatus === 'pending') ? (
          <View style={{ marginHorizontal: space.lg, marginTop: space.lg }}>
            <Notice tone="warning" title="Reminders are off" body="Your plans are saved, but notifications are turned off for LifeSync." actionLabel="Open Settings" onAction={() => Linking.openSettings()} />
          </View>
        ) : null}

        {events === null ? null : (
          <>
            <Section title="Today">
              {todays.length ? (
                todays.map((e, i) => <PlanRow key={e.eventId} event={e} onPress={() => router.push(`/event/${e.eventId}`)} last={i === todays.length - 1} />)
              ) : (
                <View style={{ padding: space.lg }}>
                  <Txt kind="subhead" color={t.c.muted}>
                    Nothing planned today. Tap + to add a plan.
                  </Txt>
                </View>
              )}
            </Section>
            {tomorrows.length ? (
              <Section title={`Tomorrow · ${formatDateShort(tomorrow)}`}>
                {tomorrows.map((e, i) => (
                  <PlanRow key={e.eventId} event={e} onPress={() => router.push(`/event/${e.eventId}`)} last={i === tomorrows.length - 1} />
                ))}
              </Section>
            ) : null}
            {later > 0 ? (
              <Pressable onPress={() => router.push('/upcoming')} accessibilityRole="link" style={{ marginHorizontal: space.xl, marginTop: space.md, minHeight: 44, justifyContent: 'center' }}>
                <Txt kind="subhead" color={t.c.primary}>
                  {later === 1 ? '1 more plan later' : `${later} more plans later`} in Upcoming
                </Txt>
              </Pressable>
            ) : null}
          </>
        )}
        <Txt kind="footnote" color={t.c.muted} style={{ marginHorizontal: space.xl, marginTop: space.md }}>
          LifeSync only reads what you paste or type into it. It never reads your chats.
        </Txt>
      </TabScreen>
      <Fab onPress={openChat} label="Add a plan" />
    </View>
  );
}

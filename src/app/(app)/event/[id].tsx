/**
 * Plan sheet (PRD step 10, F10–F11): every detail of a confirmed plan is editable in place.
 * Date and time use the platform pickers, so any minute works (6:07, 6:43…). Nothing changes
 * until Done (iOS) / Save (Android); then reminders are rescheduled to match.
 * iOS: form sheet with Close and Done (HIG). Android: Material 3 full-screen dialog with Close and Save.
 */
import React, { useCallback, useState } from 'react';
import { Linking, Platform, Pressable, TextInput, View } from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { deleteEvent, getEvent, listReminders, updateEvent } from '@/data/repos';
import { Event, offsetLabel, Reminder, REMINDER_OFFSET_CHOICES } from '@/domain/models';
import { tidyTitle } from '@/domain/proposal';
import { formatInstant, LocalDate, LocalTime, toLocalDate, toLocalTime, zonedToInstant, zoneLabel } from '@/domain/time';
import { cancelNative, rescheduleEvent } from '@/notifications/reminderService';
import { useApp } from '@/state/AppProvider';
import { AppButton, AppTextInput, ChipRow, ChoiceChip, Icon, Notice, Row, Screen, Section, StatusPill, Txt } from '@/ui/components';
import { DateTimeRows } from '@/ui/DateTimeField';
import { useAppTheme } from '@/ui/theme/ThemeProvider';
import { space, type } from '@/ui/theme/tokens';
import { IOS } from '@/ui/platform';
import { showAlert } from '@/ui/alert';

const sameSet = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x));

export default function PlanSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const app = useApp();
  const { db, session, port } = app;
  const t = useAppTheme();
  const router = useRouter();
  const userId = session!.userId;
  const [event, setEvent] = useState<Event | null | undefined>(undefined);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState<LocalDate>('');
  const [time, setTime] = useState<LocalTime>('');
  const [offsets, setOffsets] = useState<number[]>([]);
  const [location, setLocation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const e = await getEvent(db, userId, id);
    setEvent(e);
    if (!e) return;
    const rs = await listReminders(db, userId, e.eventId);
    setReminders(rs);
    setTitle(e.title);
    setDate(toLocalDate(e.startInstant, e.timeZone));
    setTime(toLocalTime(e.startInstant, e.timeZone));
    setOffsets(rs.map((r) => r.offsetMinutes));
    setLocation(e.location ?? '');
    setError(null);
  }, [db, userId, id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const dirty =
    !!event &&
    (title.trim() !== event.title ||
      date !== toLocalDate(event.startInstant, event.timeZone) ||
      time !== toLocalTime(event.startInstant, event.timeZone) ||
      (location.trim() || null) !== (event.location ?? null) ||
      !sameSet(offsets, reminders.map((r) => r.offsetMinutes)));

  async function done() {
    if (!event) return router.back();
    if (!dirty) return router.back();
    if (!title.trim()) return setError('Add a short name for the plan.');
    const startInstant = zonedToInstant(date, time, event.timeZone);
    if (startInstant <= Date.now()) return setError('Pick a time in the future.');
    setSaving(true);
    const now = Date.now();
    const updated = await updateEvent(db, userId, event.eventId, { title: tidyTitle(title), startInstant, location: location.trim() || null }, now);
    if (updated) await rescheduleEvent(db, port, userId, updated, offsets, now);
    setSaving(false);
    router.back();
  }

  function confirmDelete() {
    if (!event) return;
    showAlert('Delete this plan?', `${event.title} and its reminders will be removed. This can't be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const removed = await deleteEvent(db, userId, event.eventId);
          await cancelNative(port, removed ?? []);
          router.back();
        },
      },
    ]);
  }

  const header = (
    <Stack.Screen
      options={{
        title: IOS ? 'Plan' : 'Edit plan',
        headerLeft: () => (
          <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} style={{ padding: 6 }}>
            <Icon name="close" size={IOS ? 20 : 24} color={t.c.ink} />
          </Pressable>
        ),
        headerRight: () => (
          <Pressable onPress={done} disabled={saving} accessibilityRole="button" hitSlop={10} style={{ padding: 6, opacity: saving ? 0.4 : 1 }}>
            <Txt kind="headline" color={t.c.primary}>
              {IOS ? 'Done' : 'Save'}
            </Txt>
          </Pressable>
        ),
      }}
    />
  );

  if (event === undefined) return <Screen>{header}</Screen>;
  if (event === null) {
    return (
      <Screen>
        {header}
        <View style={{ margin: space.lg }}>
          <Notice title="Plan not found" body="It may have been deleted." />
        </View>
      </Screen>
    );
  }

  const zone = zoneLabel(event.timeZone, zonedToInstant(date, time, event.timeZone));
  const needsRetry = reminders.some((r) => (r.status === 'pending' || r.status === 'failed') && r.triggerInstant > Date.now());
  const toggle = (o: number) => setOffsets((c) => (c.includes(o) ? c.filter((x) => x !== o) : [...c, o]));

  return (
    <Screen>
      {header}
      <View style={{ marginHorizontal: space.lg, marginTop: space.md }}>
        <TextInput
          value={title}
          onChangeText={(v) => {
            setTitle(v);
            setError(null);
          }}
          maxLength={80}
          accessibilityLabel="Plan title"
          style={[type.title, { color: t.c.ink, paddingVertical: 4 }]}
        />
        <Txt kind="footnote" color={error ? t.c.danger : t.c.muted}>
          {error ?? `Tap any detail to change it. Times are in ${zone}.`}
        </Txt>
      </View>

      <Section title="When">
        <DateTimeRows date={date} time={time} minimumDate={new Date(Date.now() - 60_000)} onChange={(v) => { setDate(v.date); setTime(v.time); setError(null); }} />
      </Section>

      <Section
        title="Reminders"
        footer={app.permission === 'denied' ? 'Notifications are off for LifeSync, so these reminders cannot alert you.' : dirty ? 'Reminders are rescheduled when you save.' : undefined}
      >
        {!dirty
          ? reminders.map((r) => (
              <Row key={r.reminderId} title={offsetLabel(r.offsetMinutes)} subtitle={formatInstant(r.triggerInstant, event.timeZone)} icon={r.status === 'skipped_past' ? 'bellOff' : 'bell'} right={<StatusPill status={r.status} />} />
            ))
          : null}
        <View style={{ padding: space.lg, paddingBottom: space.sm }}>
          <ChipRow>
            {[...REMINDER_OFFSET_CHOICES].reverse().map((o) => (
              <ChoiceChip key={o} label={offsetLabel(o)} selected={offsets.includes(o)} onPress={() => toggle(o)} />
            ))}
          </ChipRow>
        </View>
      </Section>

      <View style={{ marginHorizontal: space.lg, marginTop: space.xl }}>
        <AppTextInput label="Location (optional)" value={location} onChangeText={setLocation} maxLength={120} />
      </View>

      {needsRetry ? (
        <View style={{ marginHorizontal: space.lg, marginTop: space.lg, gap: space.sm }}>
          {app.permission === 'denied' ? <AppButton label="Open Settings" variant="tonal" onPress={() => Linking.openSettings()} /> : null}
          <AppButton label="Retry reminders" variant="text" onPress={async () => { await app.retryReminders(); await load(); }} />
        </View>
      ) : null}

      <View style={{ marginHorizontal: space.lg, marginTop: space.xl, gap: space.sm }}>
        {dirty ? <AppButton label={IOS ? 'Save changes' : 'Save'} onPress={done} loading={saving} /> : null}
        <AppButton label="Delete plan" variant="destructive" onPress={confirmDelete} />
      </View>
    </Screen>
  );
}

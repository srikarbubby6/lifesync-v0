/**
 * Event detail (PRD step 10): view, intentionally edit or delete a confirmed plan.
 * F10 user-scoped storage; F11 reminder status, retry, and reconciliation after edit/delete.
 */
import React, { useCallback, useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { deleteEvent, getEvent, listReminders, updateEvent } from '@/data/repos';
import { Event, offsetLabel, Reminder, REMINDER_OFFSET_CHOICES } from '@/domain/models';
import { formatDateLong, formatTime12, LocalDate, LocalTime, toLocalDate, toLocalTime, zonedToInstant, zoneLabel, formatInstant } from '@/domain/time';
import { tidyTitle } from '@/domain/proposal';
import { cancelNative, rescheduleEvent } from '@/notifications/reminderService';
import { useApp } from '@/state/AppProvider';
import { AppButton, AppTextInput, ChipRow, ChoiceChip, Notice, Row, Screen, Section, StatusPill, Txt } from '@/ui/components';
import { DateTimeRows } from '@/ui/DateTimeField';
import { useAppTheme } from '@/ui/theme/ThemeProvider';
import { space } from '@/ui/theme/tokens';

export default function EventDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const app = useApp();
  const { db, session, port } = app;
  const t = useAppTheme();
  const router = useRouter();
  const [event, setEvent] = useState<Event | null | undefined>(undefined);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState<LocalDate>('');
  const [time, setTime] = useState<LocalTime>('');
  const [offsets, setOffsets] = useState<number[]>([]);
  const [location, setLocation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const userId = session!.userId;

  const load = useCallback(async () => {
    const e = await getEvent(db, userId, id);
    setEvent(e);
    if (e) setReminders(await listReminders(db, userId, e.eventId));
  }, [db, userId, id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (event === undefined) return <Screen>{null}</Screen>;
  if (event === null) {
    return (
      <Screen>
        <View style={{ margin: space.lg }}>
          <Notice title="Plan not found" body="It may have been deleted." />
        </View>
      </Screen>
    );
  }

  const startEdit = () => {
    setTitle(event.title);
    setDate(toLocalDate(event.startInstant, event.timeZone));
    setTime(toLocalTime(event.startInstant, event.timeZone));
    setOffsets(reminders.map((r) => r.offsetMinutes));
    setLocation(event.location ?? '');
    setError(null);
    setEditing(true);
  };

  async function save() {
    if (!title.trim()) return setError('Add a short name for the plan.');
    const startInstant = zonedToInstant(date, time, event!.timeZone);
    if (startInstant <= Date.now()) return setError('Pick a time in the future.');
    setSaving(true);
    const updated = await updateEvent(db, userId, event!.eventId, { title: tidyTitle(title), startInstant, location: location.trim() || null }, Date.now());
    if (updated) await rescheduleEvent(db, port, userId, updated, offsets, Date.now());
    setSaving(false);
    setEditing(false);
    await load();
  }

  function confirmDelete() {
    Alert.alert('Delete this plan?', `${event!.title} and its reminders will be removed. This can't be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const removed = await deleteEvent(db, userId, event!.eventId);
          await cancelNative(port, removed ?? []);
          router.back();
        },
      },
    ]);
  }

  const date0 = toLocalDate(event.startInstant, event.timeZone);
  const time0 = toLocalTime(event.startInstant, event.timeZone);
  const needsRetry = reminders.some((r) => (r.status === 'pending' || r.status === 'failed') && r.triggerInstant > Date.now());

  if (editing) {
    return (
      <Screen>
        <View style={{ marginHorizontal: space.lg, marginTop: space.lg }}>
          <AppTextInput label="Title" value={title} onChangeText={(v) => { setTitle(v); setError(null); }} maxLength={80} error={error} />
        </View>
        <Section title="When">
          <DateTimeRows date={date} time={time} minimumDate={new Date(Date.now() - 60_000)} onChange={(v) => { setDate(v.date); setTime(v.time); setError(null); }} />
        </Section>
        <Section title="Reminders">
          <View style={{ padding: space.lg, paddingBottom: space.sm }}>
            <ChipRow>
              {[...REMINDER_OFFSET_CHOICES].reverse().map((o) => (
                <ChoiceChip key={o} label={offsetLabel(o)} selected={offsets.includes(o)} onPress={() => setOffsets((c) => (c.includes(o) ? c.filter((x) => x !== o) : [...c, o]))} />
              ))}
            </ChipRow>
          </View>
        </Section>
        <View style={{ marginHorizontal: space.lg, marginTop: space.xl }}>
          <AppTextInput label="Location (optional)" value={location} onChangeText={setLocation} maxLength={120} />
        </View>
        <View style={{ marginHorizontal: space.lg, marginTop: space.xl, gap: space.sm }}>
          <AppButton label="Save changes" onPress={save} loading={saving} />
          <AppButton label="Cancel" variant="text" onPress={() => setEditing(false)} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={{ marginHorizontal: space.lg, marginTop: space.lg }}>
        <Txt kind="largeTitle" accessibilityRole="header">{event.title}</Txt>
        <Txt kind="body" color={t.c.muted} style={{ marginTop: space.xs }}>
          {formatDateLong(date0)} · {formatTime12(time0)} {zoneLabel(event.timeZone, event.startInstant)}
        </Txt>
      </View>
      <Section title="Details">
        <Row title="Date" icon="calendar" value={formatDateLong(date0)} />
        <Row title="Time" icon="clock" value={`${formatTime12(time0)} ${zoneLabel(event.timeZone, event.startInstant)}`} last={!event.location && !event.duration} />
        {event.duration ? <Row title="Duration" icon="clock" value={`${event.duration} min`} last={!event.location} /> : null}
        {event.location ? <Row title="Location" icon="location" value={event.location} last /> : null}
      </Section>
      <Section title="Reminders" footer={app.permission === 'denied' ? 'Notifications are off for LifeSync, so these reminders cannot alert you.' : undefined}>
        {reminders.length === 0 ? <Row title="No reminders" icon="bellOff" last /> : null}
        {reminders.map((r, i) => (
          <Row
            key={r.reminderId}
            title={offsetLabel(r.offsetMinutes)}
            subtitle={formatInstant(r.triggerInstant, event.timeZone)}
            icon="bell"
            right={<StatusPill status={r.status} />}
            last={i === reminders.length - 1}
          />
        ))}
      </Section>
      {needsRetry ? (
        <View style={{ marginHorizontal: space.lg, marginTop: space.lg, gap: space.sm }}>
          {app.permission === 'denied' ? <AppButton label="Open Settings" variant="tonal" onPress={() => Linking.openSettings()} /> : null}
          <AppButton label="Retry reminders" variant="text" onPress={async () => { await app.retryReminders(); await load(); }} />
        </View>
      ) : null}
      <View style={{ marginHorizontal: space.lg, marginTop: space.xl, gap: space.sm }}>
        <AppButton label="Edit plan" variant="tonal" onPress={startEdit} />
        <AppButton label="Delete plan" variant="destructive" onPress={confirmDelete} />
      </View>
    </Screen>
  );
}

/**
 * F03 User profile & preferences: a transparent, editable record of what the assistant knows.
 * Changes affect future suggestions only; existing reminders never change silently.
 */
import React, { useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import { extractInterests } from '@/domain/interests';
import { DEFAULT_REMINDER_OFFSETS, offsetLabel, REMINDER_OFFSET_CHOICES, UserProfile } from '@/domain/models';
import { deviceTimeZone, isValidTimeZone } from '@/domain/time';
import { useApp } from '@/state/AppProvider';
import { AppButton, AppTextInput, ChipRow, ChoiceChip, Row, Section, TabScreen, Txt } from '@/ui/components';
import { useAppTheme } from '@/ui/theme/ThemeProvider';
import { space } from '@/ui/theme/tokens';
import { config, isTestLoginMode } from '@/config';

type Field = 'name' | 'zone' | 'reminders' | 'interests' | 'hours' | 'profession' | null;
const HOURS = [
  { label: '9 AM – 5 PM', start: '09:00', end: '17:00' },
  { label: '9 AM – 6 PM', start: '09:00', end: '18:00' },
  { label: '10 AM – 7 PM', start: '10:00', end: '19:00' },
];

export default function Settings() {
  const app = useApp();
  const p = app.profile!;
  const t = useAppTheme();
  const [field, setField] = useState<Field>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const save = async (patch: Partial<UserProfile>) => {
    await app.updateProfile({ ...p, ...patch, updatedAt: Date.now() });
  };
  const open = (f: Field, initial = '') => {
    setField(field === f ? null : f);
    setText(initial);
    setError(null);
  };
  const hoursLabel = p.workHours ? HOURS.find((h) => h.start === p.workHours!.start && h.end === p.workHours!.end)?.label ?? `${p.workHours.start}–${p.workHours.end}` : 'Not set';
  const editor = (children: React.ReactNode) => <View style={{ padding: space.lg, paddingTop: space.sm }}>{children}</View>;

  return (
    <TabScreen title="Settings" bottomInset={space.xxl * 2}>
      <Section title="What LifeSync knows" footer="Stored only on this phone. Suggestions use these settings from now on; plans you already confirmed don't change.">
        <Row title="Name" value={p.preferredName || 'Not set'} onPress={() => open('name', p.preferredName ?? '')} />
        {field === 'name' &&
          editor(
            <>
              <AppTextInput label="Preferred name" value={text} onChangeText={setText} autoCapitalize="words" />
              <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
                <AppButton label="Save" onPress={async () => { await save({ preferredName: text.trim() || null }); setField(null); }} style={{ flex: 1 }} />
                <AppButton label="Remove" variant="text" onPress={async () => { await save({ preferredName: null }); setField(null); }} />
              </View>
            </>,
          )}
        <Row title="Time zone" value={p.timeZone} onPress={() => open('zone', '')} />
        {field === 'zone' &&
          editor(
            <>
              <ChipRow>
                {[...new Set([deviceTimeZone(), 'Asia/Kolkata', 'Asia/Dubai', 'Europe/London', 'Asia/Singapore'])].map((z) => (
                  <ChoiceChip key={z} label={z} selected={p.timeZone === z} onPress={() => save({ timeZone: z })} />
                ))}
              </ChipRow>
              <AppTextInput
                label="Other time zone"
                placeholder="e.g. Australia/Sydney"
                value={text}
                onChangeText={(v) => { setText(v); setError(null); }}
                autoCapitalize="none"
                autoCorrect={false}
                error={error}
                onSubmitEditing={async () => (isValidTimeZone(text.trim()) ? save({ timeZone: text.trim() }) : setError('Use a zone name like Asia/Kolkata.'))}
              />
            </>,
          )}
        <Row title="Default reminders" value={p.reminderOffsets.map((o) => offsetLabel(o).replace(' before', '')).join(', ') || 'None'} onPress={() => open('reminders')} />
        {field === 'reminders' &&
          editor(
            <>
              <ChipRow>
                {[...REMINDER_OFFSET_CHOICES].reverse().map((o) => (
                  <ChoiceChip
                    key={o}
                    label={offsetLabel(o)}
                    selected={p.reminderOffsets.includes(o)}
                    onPress={() => save({ reminderOffsets: p.reminderOffsets.includes(o) ? p.reminderOffsets.filter((x) => x !== o) : [...p.reminderOffsets, o].sort((a, b) => b - a) })}
                  />
                ))}
              </ChipRow>
              <Txt kind="footnote" color={t.c.muted}>Applies to new suggestions only.</Txt>
            </>,
          )}
        <Row title="Interests" value={p.interests?.length ? p.interests.join(', ') : 'None'} onPress={() => open('interests')} />
        {field === 'interests' &&
          editor(
            <>
              {p.interests?.length ? (
                <ChipRow>
                  {p.interests.map((i) => (
                    <ChoiceChip key={i} label={`${i}  ✕`} selected onPress={() => save({ interests: p.interests!.filter((x) => x !== i) })} />
                  ))}
                </ChipRow>
              ) : null}
              <AppTextInput
                label="Add interests"
                placeholder="e.g. Badminton, live music"
                value={text}
                onChangeText={setText}
                onSubmitEditing={async () => {
                  const merged = [...new Set([...(p.interests ?? []), ...extractInterests(text)])].slice(0, 12);
                  await save({ interests: merged });
                  setText('');
                }}
              />
            </>,
          )}
        <Row title="Working hours" value={hoursLabel} onPress={() => open('hours')} />
        {field === 'hours' &&
          editor(
            <ChipRow>
              {HOURS.map((h) => (
                <ChoiceChip key={h.label} label={h.label} selected={p.workHours?.start === h.start && p.workHours?.end === h.end} onPress={() => save({ workHours: { start: h.start, end: h.end } })} />
              ))}
              <ChoiceChip label="Not set" selected={!p.workHours} onPress={() => save({ workHours: null })} />
            </ChipRow>,
          )}
        <Row title="Profession" value={p.profession || 'Not set'} onPress={() => open('profession', p.profession ?? '')} last={field !== 'profession'} />
        {field === 'profession' &&
          editor(
            <>
              <AppTextInput label="Profession (optional)" value={text} onChangeText={setText} />
              <AppButton label="Save" onPress={async () => { await save({ profession: text.trim() || null }); setField(null); }} style={{ marginTop: space.md }} />
            </>,
          )}
      </Section>

      <Section title="Notifications" footer={app.permission === 'denied' ? 'Notifications are off. Your plans are still saved, but reminders cannot alert you.' : 'Reminders are delivered by your phone, subject to Focus and battery settings.'}>
        <Row title="Status" icon="bell" value={app.permission === 'granted' ? 'On' : app.permission === 'denied' ? 'Off' : 'Not asked yet'} />
        {app.permission === 'undetermined' ? <Row title="Allow notifications" onPress={() => app.requestNotificationPermission()} last /> : <Row title="Open phone settings" onPress={() => Linking.openSettings()} last />}
      </Section>

      <Section title="Account" footer={config.mode === 'mock' ? 'Demo mode: sign-in and AI run on this phone with test data.' : isTestLoginMode() ? 'Test login: sign-in stays on this phone; plans are read by Claude through your test server.' : undefined}>
        <Row title="Signed in as" value={app.session?.email} icon="person" />
        <Row
          title="Reset preferences to defaults"
          onPress={() =>
            Alert.alert('Reset preferences?', 'Name, interests, working hours and profession are cleared; reminders go back to 1 day and 1 hour before.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Reset', style: 'destructive', onPress: () => save({ preferredName: null, interests: null, workHours: null, profession: null, reminderOffsets: DEFAULT_REMINDER_OFFSETS }) },
            ])
          }
        />
        <Row title="Sign out" onPress={() => app.signOut()} />
        <Row
          title="Delete my data on this phone"
          destructive
          last
          onPress={() =>
            Alert.alert('Delete all your LifeSync data?', 'Your profile, plans and reminders on this phone are removed and you are signed out. This cannot be undone.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete', style: 'destructive', onPress: () => app.deleteLocalData() },
            ])
          }
        />
      </Section>
      <Txt kind="footnote" color={t.c.muted} style={{ textAlign: 'center', marginTop: space.xl }}>
        LifeSync V0 prototype · only what you paste is analysed
      </Txt>
    </TabScreen>
  );
}

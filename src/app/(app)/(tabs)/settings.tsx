/**
 * F03 User profile & preferences: a transparent, editable record of what the assistant knows.
 * Changes affect future suggestions only; existing reminders never change silently.
 */
import React, { useState } from 'react';
import { Linking, View } from 'react-native';
import { extractInterests, INTEREST_OPTIONS, MAX_INTERESTS } from '@/domain/interests';
import { gmtOffsetLabel, zoneDisplayName } from '@/domain/timeZones';
import { useRouter } from 'expo-router';
import { DEFAULT_REMINDER_OFFSETS, offsetLabel, REMINDER_OFFSET_CHOICES, UserProfile } from '@/domain/models';
import { useApp } from '@/state/AppProvider';
import { AppButton, AppTextInput, ChipRow, ChoiceChip, OptionChip, Row, Section, TabScreen, Txt } from '@/ui/components';
import { useAppTheme } from '@/ui/theme/ThemeProvider';
import { space } from '@/ui/theme/tokens';
import { config, isTestLoginMode } from '@/config';
import { IS_WEB } from '@/ui/platform';
import { showAlert } from '@/ui/alert';

type Field = 'name' | 'reminders' | 'interests' | 'hours' | 'profession' | null;
const HOURS = [
  { label: '9 AM – 5 PM', start: '09:00', end: '17:00' },
  { label: '9 AM – 6 PM', start: '09:00', end: '18:00' },
  { label: '10 AM – 7 PM', start: '10:00', end: '19:00' },
];

export default function Settings() {
  const app = useApp();
  const p = app.profile!;
  const t = useAppTheme();
  const router = useRouter();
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
  const hoursLabel = p.workHours ? (HOURS.find((h) => h.start === p.workHours!.start && h.end === p.workHours!.end)?.label ?? `${p.workHours.start}–${p.workHours.end}`) : 'Not set';
  const editor = (children: React.ReactNode) => <View style={{ padding: space.lg, paddingTop: space.sm }}>{children}</View>;

  return (
    <TabScreen title="Settings" bottomInset={space.xxl * 2}>
      <Section title="What LifeSync knows" footer="Stored only on this phone. Suggestions use these settings from now on; plans you already confirmed don't change.">
        <Row title="Name" value={p.preferredName || 'Not set'} onPress={() => open('name', p.preferredName ?? '')} />
        {field === 'name' &&
          editor(
            <>
              <AppTextInput label="Preferred name" value={text} onChangeText={setText} autoCapitalize="words" />
              <View
                style={{
                  flexDirection: 'row',
                  gap: space.sm,
                  marginTop: space.md,
                }}
              >
                <AppButton
                  label="Save"
                  onPress={async () => {
                    await save({ preferredName: text.trim() || null });
                    setField(null);
                  }}
                  style={{ flex: 1 }}
                />
                <AppButton
                  label="Remove"
                  variant="text"
                  onPress={async () => {
                    await save({ preferredName: null });
                    setField(null);
                  }}
                />
              </View>
            </>,
          )}
        <Row title="Time zone" value={`${zoneDisplayName(p.timeZone).split(',')[0]} · ${gmtOffsetLabel(p.timeZone)}`} onPress={() => router.push('/time-zone')} />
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
                    onPress={() =>
                      save({
                        reminderOffsets: p.reminderOffsets.includes(o) ? p.reminderOffsets.filter((x) => x !== o) : [...p.reminderOffsets, o].sort((a, b) => b - a),
                      })
                    }
                  />
                ))}
              </ChipRow>
              <Txt kind="footnote" color={t.c.muted}>
                Applies to new suggestions only.
              </Txt>
            </>,
          )}
        <Row title="Plans for" value={p.interests?.length ? `${p.interests.length} picked` : 'None'} onPress={() => open('interests')} />
        {field === 'interests' &&
          editor(
            <>
              <ChipRow>
                {[...INTEREST_OPTIONS, ...(p.interests ?? []).filter((i) => !INTEREST_OPTIONS.some((o) => o.label === i)).map((label) => ({ label, emoji: '⭐' }))].map((o) => {
                  const on = !!p.interests?.includes(o.label);
                  return (
                    <OptionChip
                      key={o.label}
                      emoji={o.emoji}
                      label={o.label}
                      selected={on}
                      onPress={() => {
                        const cur = p.interests ?? [];
                        const nextList = on ? cur.filter((x) => x !== o.label) : [...cur, o.label].slice(0, MAX_INTERESTS);
                        save({ interests: nextList.length ? nextList : null });
                      }}
                    />
                  );
                })}
              </ChipRow>
              <AppTextInput
                label="Add your own"
                placeholder="e.g. Badminton, live music"
                value={text}
                onChangeText={setText}
                returnKeyType="done"
                onSubmitEditing={async () => {
                  const merged = [...new Set([...(p.interests ?? []), ...extractInterests(text)])].slice(0, MAX_INTERESTS);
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
              <AppButton
                label="Save"
                onPress={async () => {
                  await save({ profession: text.trim() || null });
                  setField(null);
                }}
                style={{ marginTop: space.md }}
              />
            </>,
          )}
      </Section>

      {IS_WEB ? (
        <Section title="Notifications" footer="This is the web demo: reminders are set exactly as on a phone, but a browser can't ring them. Install the app to get real reminders.">
          <Row title="Status" icon="bell" value="Demo" last />
        </Section>
      ) : (
        <Section
          title="Notifications"
          footer={
            app.permission === 'denied'
              ? 'Notifications are off. Your plans are still saved, but reminders cannot alert you.'
              : 'Reminders are delivered by your phone, subject to Focus and battery settings.'
          }
        >
          <Row title="Status" icon="bell" value={app.permission === 'granted' ? 'On' : app.permission === 'denied' ? 'Off' : 'Not asked yet'} />
          {app.permission === 'undetermined' ? (
            <Row title="Allow notifications" onPress={() => app.requestNotificationPermission()} last />
          ) : (
            <Row title="Open phone settings" onPress={() => Linking.openSettings()} last />
          )}
        </Section>
      )}

      <Section
        title="Account"
        footer={
          config.mode === 'mock'
            ? 'Demo mode: sign-in and AI run on this phone with test data.'
            : isTestLoginMode()
              ? 'Test login: sign-in stays on this phone; plans are read by Claude through your test server.'
              : undefined
        }
      >
        <Row title="Signed in as" value={app.session?.email} icon="person" />
        <Row
          title="Reset preferences to defaults"
          onPress={() =>
            showAlert('Reset preferences?', 'Name, interests, working hours and profession are cleared; reminders go back to 1 day and 1 hour before.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Reset',
                style: 'destructive',
                onPress: () =>
                  save({
                    preferredName: null,
                    interests: null,
                    workHours: null,
                    profession: null,
                    reminderOffsets: DEFAULT_REMINDER_OFFSETS,
                  }),
              },
            ])
          }
        />
        <Row title="Sign out" onPress={() => app.signOut()} />
        <Row
          title="Delete my data on this phone"
          destructive
          last
          onPress={() =>
            showAlert('Delete all your LifeSync data?', 'Your profile, plans and reminders on this phone are removed and you are signed out. This cannot be undone.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: () => app.deleteLocalData(),
              },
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

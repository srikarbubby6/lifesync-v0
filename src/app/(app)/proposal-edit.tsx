/**
 * F09 Edit: change the proposal before approving it. Every edit creates a new revision and is
 * revalidated; Confirm only ever applies to the latest displayed revision.
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { offsetLabel, REMINDER_OFFSET_CHOICES } from '@/domain/models';
import { applyEdit } from '@/domain/proposal';
import { addDays, LocalDate, LocalTime, toLocalDate } from '@/domain/time';
import { persistOutcome } from '@/services/assistant';
import { useApp } from '@/state/AppProvider';
import { draftStore, useCurrentOutcome } from '@/state/draftStore';
import { AppButton, AppTextInput, ChipRow, ChoiceChip, Notice, Screen, Section, Txt } from '@/ui/components';
import { DateTimeRows } from '@/ui/DateTimeField';
import { useAppTheme } from '@/ui/theme/ThemeProvider';
import { space } from '@/ui/theme/tokens';

export default function ProposalEdit() {
  const { db, session } = useApp();
  const t = useAppTheme();
  const router = useRouter();
  const outcome = useCurrentOutcome();
  const draft = outcome?.kind === 'proposal' || outcome?.kind === 'clarify' ? outcome.draft : null;
  const today = toLocalDate(Date.now(), draft?.timeZone ?? 'UTC');
  const [title, setTitle] = useState(draft?.title ?? '');
  const [date, setDate] = useState<LocalDate>(draft?.date ?? addDays(today, 1));
  const [time, setTime] = useState<LocalTime>(draft?.time ?? '09:00');
  const [offsets, setOffsets] = useState<number[]>(draft?.reminderOffsets ?? []);
  const [location, setLocation] = useState(draft?.location ?? '');
  const [error, setError] = useState<string | null>(null);

  if (!draft || !session) {
    return (
      <Screen>
        <View style={{ margin: space.lg }}>
          <Notice title="Nothing to edit" body="This suggestion is no longer open." />
        </View>
      </Screen>
    );
  }

  async function save() {
    if (!title.trim()) return setError('Add a short name for the plan.');
    const next = applyEdit(draft!, { title, date, time, reminderOffsets: offsets, location: location.trim() || null }, Date.now());
    await persistOutcome(db, session!.userId, next, Date.now());
    draftStore.set(next);
    router.back();
  }

  return (
    <Screen>
      <Txt kind="subhead" color={t.c.muted} style={{ marginHorizontal: space.lg, marginTop: space.lg }}>
        Changes aren't saved until you confirm the plan.
      </Txt>
      <View style={{ marginHorizontal: space.lg, marginTop: space.lg }}>
        <AppTextInput label="Title" value={title} onChangeText={(v) => { setTitle(v); setError(null); }} error={error} maxLength={80} />
      </View>
      <Section title="When">
        <DateTimeRows date={date} time={time} minimumDate={new Date(Date.now() - 60_000)} onChange={(v) => { setDate(v.date); setTime(v.time); }} />
      </Section>
      <Section title="Reminders" footer="Reminders whose time has already passed are skipped and shown on the plan.">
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
        <AppButton label="Update suggestion" onPress={save} />
        <AppButton label="Cancel" variant="text" onPress={() => router.back()} />
      </View>
    </Screen>
  );
}

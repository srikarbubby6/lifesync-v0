/**
 * F02 Personalized onboarding (hybrid): a few predefined conversational questions with
 * editable answers. Optional questions can be skipped. Extracted facts are shown for review
 * and only saved when the user taps Save. No profession/relationships/hobbies are required.
 */
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useApp } from '@/state/AppProvider';
import { DEFAULT_REMINDER_OFFSETS, offsetLabel, REMINDER_OFFSET_CHOICES, UserProfile } from '@/domain/models';
import { extractInterests } from '@/domain/interests';
import { deviceTimeZone, isValidTimeZone, LocalTime } from '@/domain/time';
import { AppButton, AppTextInput, ChipRow, ChoiceChip, Row, Screen, Section, Txt } from '@/ui/components';
import { useAppTheme } from '@/ui/theme/ThemeProvider';
import { radius, space } from '@/ui/theme/tokens';

type Step = 'intro' | 'name' | 'zone' | 'reminders' | 'interests' | 'hours' | 'review';
const ORDER: Step[] = ['intro', 'name', 'zone', 'reminders', 'interests', 'hours', 'review'];
const ZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Europe/London', 'Asia/Singapore', 'America/New_York'];
const HOURS: { label: string; value: { start: LocalTime; end: LocalTime } }[] = [
  { label: '9 AM – 5 PM', value: { start: '09:00', end: '17:00' } },
  { label: '9 AM – 6 PM', value: { start: '09:00', end: '18:00' } },
  { label: '10 AM – 7 PM', value: { start: '10:00', end: '19:00' } },
];

export default function Onboarding() {
  const { session, updateProfile } = useApp();
  const t = useAppTheme();
  const detected = useMemo(() => deviceTimeZone(), []);
  const [step, setStep] = useState<Step>('intro');
  const [returnToReview, setReturnToReview] = useState(false);
  const [name, setName] = useState('');
  const [zone, setZone] = useState(detected);
  const [zoneText, setZoneText] = useState('');
  const [zoneError, setZoneError] = useState<string | null>(null);
  const [offsets, setOffsets] = useState<number[]>(DEFAULT_REMINDER_OFFSETS);
  const [interestText, setInterestText] = useState('');
  const [interests, setInterests] = useState<string[]>([]);
  const [hours, setHours] = useState<{ start: LocalTime; end: LocalTime } | null>(null);
  const [saving, setSaving] = useState(false);

  const index = ORDER.indexOf(step);
  const go = (s: Step) => setStep(s);
  const next = () => {
    if (returnToReview) {
      setReturnToReview(false);
      return go('review');
    }
    go(ORDER[Math.min(index + 1, ORDER.length - 1)]);
  };
  const edit = (s: Step) => {
    setReturnToReview(true);
    go(s);
  };

  async function save() {
    if (!session) return;
    setSaving(true);
    const p: UserProfile = {
      userId: session.userId,
      onboardingComplete: true,
      preferredName: name.trim() || null,
      timeZone: zone,
      reminderOffsets: offsets,
      interests: interests.length ? interests : null,
      workHours: hours,
      profession: null,
      updatedAt: Date.now(),
    };
    await updateProfile(p);
  }

  const bubble = (text: string, sub?: string) => (
    <View style={{ marginHorizontal: space.lg, marginTop: space.xl, padding: space.lg, borderRadius: radius.lg, borderTopLeftRadius: radius.sm, backgroundColor: t.c.primaryContainer, alignSelf: 'flex-start', maxWidth: '92%' }}>
      <Txt kind="body" color={t.c.onPrimaryContainer}>{text}</Txt>
      {sub ? <Txt kind="subhead" color={t.c.onPrimaryContainer} style={{ marginTop: space.xs, opacity: 0.8 }}>{sub}</Txt> : null}
    </View>
  );
  const actions = (primary: React.ReactNode, skip?: boolean) => (
    <View style={{ marginHorizontal: space.lg, marginTop: space.xl, gap: space.sm }}>
      {primary}
      {skip ? <AppButton label="Skip" variant="text" onPress={next} /> : null}
    </View>
  );

  return (
    <Screen contentStyle={{ paddingTop: space.xxl * 1.5 }}>
      {step !== 'intro' && step !== 'review' ? (
        <Txt kind="footnote" color={t.c.muted} style={{ marginHorizontal: space.lg }}>
          Step {index} of 5
        </Txt>
      ) : null}

      {step === 'intro' && (
        <>
          <Txt kind="largeTitle" style={{ marginHorizontal: space.lg }} accessibilityRole="header">Let's set you up</Txt>
          {bubble("Hi, I'm LifeSync. Paste a plan from any message and I'll suggest an event with reminders. I'll always ask before saving anything.")}
          {bubble('A few quick questions first. It takes under a minute, and you can skip anything optional.')}
          {actions(<AppButton label="Start" onPress={next} />)}
        </>
      )}

      {step === 'name' && (
        <>
          {bubble('What should I call you?', 'Optional')}
          <View style={{ marginHorizontal: space.lg, marginTop: space.lg }}>
            <AppTextInput label="Preferred name" placeholder="e.g. Arjun" value={name} onChangeText={setName} autoCapitalize="words" returnKeyType="next" onSubmitEditing={next} />
          </View>
          {actions(<AppButton label="Continue" onPress={next} disabled={!name.trim()} />, true)}
        </>
      )}

      {step === 'zone' && (
        <>
          {bubble('Which time zone are you in?', 'I use this to work out "tomorrow" and "6 AM" correctly.')}
          <View style={{ marginHorizontal: space.lg, marginTop: space.lg }}>
            <ChipRow>
              {[...new Set([detected, ...ZONES])].map((z) => (
                <ChoiceChip key={z} label={z === detected ? `${z} (this phone)` : z} selected={zone === z} onPress={() => setZone(z)} />
              ))}
            </ChipRow>
            <AppTextInput
              label="Other time zone"
              placeholder="e.g. Australia/Sydney"
              value={zoneText}
              onChangeText={(v) => {
                setZoneText(v);
                setZoneError(null);
              }}
              autoCapitalize="none"
              autoCorrect={false}
              error={zoneError}
              style={{ marginTop: space.sm }}
              onSubmitEditing={() => {
                if (isValidTimeZone(zoneText.trim())) setZone(zoneText.trim());
                else setZoneError('Use a zone name like Asia/Kolkata.');
              }}
            />
          </View>
          {actions(<AppButton label={`Use ${zone}`} onPress={next} />)}
        </>
      )}

      {step === 'reminders' && (
        <>
          {bubble('How early should I remind you before a plan?', 'Pick one or more. You can change this for any single plan.')}
          <View style={{ marginHorizontal: space.lg, marginTop: space.lg }}>
            <ChipRow>
              {[...REMINDER_OFFSET_CHOICES].reverse().map((o) => (
                <ChoiceChip
                  key={o}
                  label={offsetLabel(o)}
                  selected={offsets.includes(o)}
                  onPress={() => setOffsets((cur) => (cur.includes(o) ? cur.filter((x) => x !== o) : [...cur, o].sort((a, b) => b - a)))}
                />
              ))}
            </ChipRow>
          </View>
          {actions(<AppButton label="Continue" onPress={next} disabled={offsets.length === 0} />)}
        </>
      )}

      {step === 'interests' && (
        <>
          {bubble('What do you enjoy outside work?', 'Optional. Helps me name plans well. I only use what you approve.')}
          <View style={{ marginHorizontal: space.lg, marginTop: space.lg }}>
            <AppTextInput
              label="Interests"
              placeholder="e.g. Cricket and movies"
              value={interestText}
              onChangeText={setInterestText}
              onSubmitEditing={() => setInterests(extractInterests(interestText))}
              returnKeyType="done"
            />
            {interestText.trim() && !interests.length ? (
              <AppButton label="Suggest interests" variant="tonal" onPress={() => setInterests(extractInterests(interestText))} style={{ marginTop: space.md }} />
            ) : null}
            {interests.length ? (
              <View style={{ marginTop: space.lg }}>
                <Txt kind="subhead" color={t.c.muted} style={{ marginBottom: space.sm }}>
                  Proposed interests. Tap one to remove it.
                </Txt>
                <ChipRow>
                  {interests.map((i) => (
                    <ChoiceChip key={i} label={`${i}  ✕`} selected onPress={() => setInterests((cur) => cur.filter((x) => x !== i))} />
                  ))}
                </ChipRow>
              </View>
            ) : null}
          </View>
          {actions(<AppButton label="Save interests" onPress={next} disabled={!interests.length} />, true)}
        </>
      )}

      {step === 'hours' && (
        <>
          {bubble('Do you have usual working hours?', 'Optional. I never assume a plan from these.')}
          <View style={{ marginHorizontal: space.lg, marginTop: space.lg }}>
            <ChipRow>
              {HOURS.map((h) => (
                <ChoiceChip key={h.label} label={h.label} selected={hours?.start === h.value.start && hours?.end === h.value.end} onPress={() => setHours(h.value)} />
              ))}
            </ChipRow>
          </View>
          {actions(<AppButton label="Continue" onPress={next} disabled={!hours} />, true)}
        </>
      )}

      {step === 'review' && (
        <>
          <Txt kind="largeTitle" style={{ marginHorizontal: space.lg }} accessibilityRole="header">Review your profile</Txt>
          <Txt kind="body" color={t.c.muted} style={{ marginHorizontal: space.lg, marginTop: space.sm }}>
            This is everything LifeSync stores about you, on this phone. You can change it anytime in Settings.
          </Txt>
          <Section title="Your details">
            <Row title="Name" value={name.trim() || 'Not set'} onPress={() => edit('name')} />
            <Row title="Time zone" value={zone} onPress={() => edit('zone')} />
            <Row title="Reminders" value={offsets.map((o) => offsetLabel(o).replace(' before', '')).join(', ')} onPress={() => edit('reminders')} />
            <Row title="Interests" value={interests.length ? interests.join(', ') : 'None'} onPress={() => edit('interests')} />
            <Row title="Working hours" value={hours ? HOURS.find((h) => h.value.start === hours.start && h.value.end === hours.end)?.label ?? `${hours.start}–${hours.end}` : 'Not set'} onPress={() => edit('hours')} last />
          </Section>
          {actions(<AppButton label="Save and continue" onPress={save} loading={saving} />)}
        </>
      )}
    </Screen>
  );
}

/**
 * F02 Personalized onboarding, one question per screen (the pattern Monzo and Revolut use):
 * a big question, a grey line saying why we ask, tap-to-pick options, and the main button pinned
 * at the bottom. Optional questions can be skipped. Everything is shown for review and saved only
 * when the user taps the last button. Reminder timing is NOT asked here: new plans use the
 * default reminders, and the user can change them in Settings or on any plan.
 */
import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '@/state/AppProvider';
import { DEFAULT_REMINDER_OFFSETS, UserProfile } from '@/domain/models';
import { extractInterests, INTEREST_OPTIONS, MAX_INTERESTS } from '@/domain/interests';
import { deviceTimeZone, LocalTime } from '@/domain/time';
import { canonicalZone, gmtOffsetLabel, zoneDisplayName } from '@/domain/timeZones';
import { AppButton, AppTextInput, ChipRow, Icon, OptionChip, Row, Section, Txt } from '@/ui/components';
import { IOS, MAX_CONTENT_WIDTH } from '@/ui/platform';
import { TimeZonePicker } from '@/ui/TimeZonePicker';
import { useAppTheme } from '@/ui/theme/ThemeProvider';
import { space } from '@/ui/theme/tokens';

type Step = 'welcome' | 'name' | 'zone' | 'plans' | 'hours' | 'review';
const QUESTIONS: Step[] = ['name', 'zone', 'plans', 'hours'];

type Hours = { start: LocalTime; end: LocalTime } | null;
const HOURS: { label: string; emoji: string; value: Hours }[] = [
  {
    label: '9 AM – 5 PM',
    emoji: '🕘',
    value: { start: '09:00', end: '17:00' },
  },
  {
    label: '9 AM – 6 PM',
    emoji: '🕘',
    value: { start: '09:00', end: '18:00' },
  },
  {
    label: '10 AM – 7 PM',
    emoji: '🕙',
    value: { start: '10:00', end: '19:00' },
  },
  { label: 'Shifts that change', emoji: '🔄', value: null },
];
const hoursLabel = (h: Hours, picked: boolean) =>
  h ? (HOURS.find((o) => o.value?.start === h.start && o.value?.end === h.end)?.label ?? `${h.start}–${h.end}`) : picked ? 'Shifts that change' : 'Not set';

export default function Onboarding() {
  const { session, updateProfile } = useApp();
  const t = useAppTheme();
  const insets = useSafeAreaInsets();
  const detected = useMemo(() => canonicalZone(deviceTimeZone()), []);
  const [step, setStep] = useState<Step>('welcome');
  const [fromReview, setFromReview] = useState(false);
  const [name, setName] = useState('');
  const [zone, setZone] = useState(detected);
  const [interests, setInterests] = useState<string[]>([]);
  const [ownText, setOwnText] = useState('');
  const [addingOwn, setAddingOwn] = useState(false);
  const [hours, setHours] = useState<Hours>(null);
  const [hoursPicked, setHoursPicked] = useState(false);
  const [saving, setSaving] = useState(false);

  const qIndex = QUESTIONS.indexOf(step);
  const go = (s: Step) => setStep(s);
  const next = () => {
    if (fromReview) {
      setFromReview(false);
      return go('review');
    }
    if (step === 'welcome') return go(QUESTIONS[0]);
    go(qIndex === QUESTIONS.length - 1 ? 'review' : QUESTIONS[qIndex + 1]);
  };
  const back = () => {
    if (fromReview) {
      setFromReview(false);
      return go('review');
    }
    if (step === 'review') return go(QUESTIONS[QUESTIONS.length - 1]);
    go(qIndex <= 0 ? 'welcome' : QUESTIONS[qIndex - 1]);
  };
  const edit = (s: Step) => {
    setFromReview(true);
    go(s);
  };

  const toggleInterest = (label: string) => setInterests((cur) => (cur.includes(label) ? cur.filter((x) => x !== label) : cur.length >= MAX_INTERESTS ? cur : [...cur, label]));
  const addOwn = () => {
    const extra = extractInterests(ownText).filter((x) => !interests.some((i) => i.toLowerCase() === x.toLowerCase()));
    setInterests((cur) => [...cur, ...extra].slice(0, MAX_INTERESTS));
    setOwnText('');
    setAddingOwn(false);
  };

  async function save() {
    if (!session) return;
    setSaving(true);
    const p: UserProfile = {
      userId: session.userId,
      onboardingComplete: true,
      preferredName: name.trim() || null,
      timeZone: zone,
      reminderOffsets: DEFAULT_REMINDER_OFFSETS,
      interests: interests.length ? interests : null,
      workHours: hours,
      profession: null,
      updatedAt: Date.now(),
    };
    await updateProfile(p);
  }

  /* ---------- shared frame: top bar, question, why-we-ask, content, pinned button ---------- */
  const frame = (opts: {
    title: string;
    why?: string;
    children?: React.ReactNode;
    /** Content that manages its own scrolling (the time zone list). */
    fixed?: React.ReactNode;
    primary: {
      label: string;
      onPress: () => void;
      disabled?: boolean;
      loading?: boolean;
    };
    optional?: boolean;
  }) => (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.c.screenBg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View
        style={{
          flex: 1,
          width: '100%',
          maxWidth: MAX_CONTENT_WIDTH,
          alignSelf: 'center',
          paddingTop: insets.top,
        }}
      >
        {/* Top bar: back, progress, skip */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            minHeight: 44,
            paddingHorizontal: space.sm,
          }}
        >
          {step !== 'welcome' ? (
            <Pressable
              onPress={back}
              accessibilityRole="button"
              accessibilityLabel="Back"
              hitSlop={8}
              style={{
                width: 44,
                height: 44,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="back" size={IOS ? 20 : 24} color={IOS ? t.c.primary : t.c.ink} />
            </Pressable>
          ) : (
            <View style={{ width: 44 }} />
          )}
          <View
            style={{
              flex: 1,
              flexDirection: 'row',
              gap: 4,
              paddingHorizontal: space.sm,
            }}
            accessible
            accessibilityLabel={qIndex >= 0 ? `Question ${qIndex + 1} of ${QUESTIONS.length}` : undefined}
          >
            {qIndex >= 0 || step === 'review'
              ? QUESTIONS.map((q, i) => (
                  <View
                    key={q}
                    style={{
                      flex: 1,
                      height: 4,
                      borderRadius: 2,
                      backgroundColor: step === 'review' || i <= qIndex ? t.c.primary : t.c.separator,
                    }}
                  />
                ))
              : null}
          </View>
          {opts.optional && !fromReview ? (
            <Pressable
              onPress={next}
              accessibilityRole="button"
              hitSlop={8}
              style={{
                minWidth: 44,
                height: 44,
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: space.sm,
              }}
            >
              <Txt kind={IOS ? 'body' : 'label'} color={t.c.primary}>
                Skip
              </Txt>
            </Pressable>
          ) : (
            <View style={{ width: 44 }} />
          )}
        </View>

        {(() => {
          const heading = (
            <View
              style={{
                paddingHorizontal: space.xl,
                paddingTop: space.lg,
                paddingBottom: space.lg,
              }}
            >
              <Txt kind="largeTitle" accessibilityRole="header" style={IOS ? { fontSize: 30, lineHeight: 36 } : undefined}>
                {opts.title}
              </Txt>
              {opts.why ? (
                <Txt kind="body" color={t.c.muted} style={{ marginTop: space.sm }}>
                  {opts.why}
                </Txt>
              ) : null}
            </View>
          );
          return opts.fixed ? (
            <View style={{ flex: 1 }}>
              {heading}
              {opts.fixed}
            </View>
          ) : (
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: space.xl }} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
              {heading}
              <View style={{ paddingHorizontal: space.xl }}>{opts.children}</View>
            </ScrollView>
          );
        })()}

        {/* Pinned main button */}
        <View
          style={{
            paddingHorizontal: space.xl,
            paddingTop: space.md,
            paddingBottom: Math.max(insets.bottom, space.lg),
            borderTopWidth: IOS ? 0 : 0,
            backgroundColor: t.c.screenBg,
          }}
        >
          <AppButton label={fromReview && step !== 'review' ? 'Done' : opts.primary.label} onPress={opts.primary.onPress} disabled={opts.primary.disabled} loading={opts.primary.loading} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );

  /* ---------- screens ---------- */
  if (step === 'welcome') {
    const point = (emoji: string, title: string, body: string) => (
      <View style={{ flexDirection: 'row', gap: space.md, marginBottom: space.lg }}>
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: t.c.primaryContainer,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Txt kind="title">{emoji}</Txt>
        </View>
        <View style={{ flex: 1 }}>
          <Txt kind="headline">{title}</Txt>
          <Txt kind="subhead" color={t.c.muted} style={{ marginTop: 2 }}>
            {body}
          </Txt>
        </View>
      </View>
    );
    return frame({
      title: "Hi, I'm LifeSync",
      why: 'I turn plans from your messages into events with reminders.',
      primary: { label: 'Get started', onPress: next },
      children: (
        <View style={{ marginTop: space.sm }}>
          {point('💬', 'Paste or type any plan', '“Cricket tomorrow at 6” becomes an event, with reminders set for you.')}
          {point('✅', 'Nothing is saved until you say so', 'You check every plan before it goes on your list.')}
          {point('📱', 'Your plans stay on this phone', 'Four quick questions, and you can skip the optional ones.')}
        </View>
      ),
    });
  }

  if (step === 'name') {
    return frame({
      title: 'What should I call you?',
      why: 'We ask so LifeSync can greet you by name.',
      optional: true,
      primary: { label: 'Next', onPress: next, disabled: !name.trim() },
      children: (
        <AppTextInput
          label="Your name"
          placeholder="e.g. Arjun"
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
          autoComplete="given-name"
          textContentType="givenName"
          returnKeyType="next"
          onSubmitEditing={() => name.trim() && next()}
          autoFocus
        />
      ),
    });
  }

  if (step === 'zone') {
    return frame({
      title: 'Where are you right now?',
      why: 'We ask so “tomorrow at 6” means 6 o’clock where you are. Every time zone in the world is here.',
      primary: {
        label: `Use ${zoneDisplayName(zone).split(',')[0]} (${gmtOffsetLabel(zone)})`,
        onPress: next,
      },
      fixed: <TimeZonePicker value={zone} deviceZone={detected} onChange={setZone} bottomInset={space.md} />,
    });
  }

  if (step === 'plans') {
    const custom = interests.filter((i) => !INTEREST_OPTIONS.some((o) => o.label === i));
    return frame({
      title: 'What do you make plans for?',
      why: 'We ask so LifeSync can name your plans well. Pick as many as you like.',
      optional: true,
      primary: {
        label: interests.length ? `Next (${interests.length} picked)` : 'Next',
        onPress: next,
        disabled: !interests.length,
      },
      children: (
        <>
          <ChipRow>
            {INTEREST_OPTIONS.map((o) => (
              <OptionChip key={o.label} emoji={o.emoji} label={o.label} selected={interests.includes(o.label)} onPress={() => toggleInterest(o.label)} />
            ))}
            {custom.map((c) => (
              <OptionChip key={c} emoji="⭐" label={c} selected onPress={() => toggleInterest(c)} />
            ))}
            {!addingOwn ? <OptionChip emoji="➕" label="Add your own" onPress={() => setAddingOwn(true)} /> : null}
          </ChipRow>
          {addingOwn ? (
            <View style={{ marginTop: space.sm }}>
              <AppTextInput
                label="Your own"
                placeholder="e.g. Pottery, Bharatanatyam class"
                value={ownText}
                onChangeText={setOwnText}
                onSubmitEditing={addOwn}
                returnKeyType="done"
                autoFocus
                helper="Separate several with commas."
              />
              <View
                style={{
                  flexDirection: 'row',
                  gap: space.sm,
                  marginTop: space.sm,
                }}
              >
                <AppButton label="Add" variant="tonal" onPress={addOwn} disabled={!ownText.trim()} style={{ flex: 1 }} />
                <AppButton
                  label="Cancel"
                  variant="text"
                  onPress={() => {
                    setOwnText('');
                    setAddingOwn(false);
                  }}
                />
              </View>
            </View>
          ) : null}
          {interests.length >= MAX_INTERESTS ? (
            <Txt kind="footnote" color={t.c.muted} style={{ marginTop: space.sm }}>
              That’s the most I keep ({MAX_INTERESTS}). Tap one to swap it.
            </Txt>
          ) : null}
        </>
      ),
    });
  }

  if (step === 'hours') {
    return frame({
      title: 'When do you usually work or study?',
      why: 'We ask so suggestions fit around your day. I never create a plan from this.',
      optional: true,
      primary: { label: 'Next', onPress: next, disabled: !hoursPicked },
      children: (
        <ChipRow>
          {HOURS.map((h) => {
            const selected = hoursPicked && (h.value ? hours?.start === h.value.start && hours?.end === h.value.end : hours === null);
            return (
              <OptionChip
                key={h.label}
                emoji={h.emoji}
                label={h.label}
                selected={selected}
                onPress={() => {
                  setHours(h.value);
                  setHoursPicked(true);
                }}
              />
            );
          })}
        </ChipRow>
      ),
    });
  }

  // review
  return frame({
    title: name.trim() ? `All set, ${name.trim()}?` : 'All set?',
    why: 'This is everything LifeSync knows about you. It stays on this phone. Tap anything to change it.',
    primary: { label: 'Start using LifeSync', onPress: save, loading: saving },
    children: (
      <View style={{ marginHorizontal: -space.lg }}>
        <Section style={{ marginTop: 0 }} footer="New plans get reminders 1 day and 1 hour before. You can change this in Settings, or on any plan.">
          <Row title="Name" value={name.trim() || 'Not set'} onPress={() => edit('name')} />
          <Row title="Time zone" value={`${zoneDisplayName(zone).split(',')[0]} · ${gmtOffsetLabel(zone)}`} onPress={() => edit('zone')} />
          <Row title="Plans for" value={interests.length ? `${interests.length} picked` : 'None'} onPress={() => edit('plans')} />
          <Row title="Usual hours" value={hoursLabel(hours, hoursPicked)} onPress={() => edit('hours')} last />
        </Section>
        {interests.length ? (
          <Txt kind="footnote" color={t.c.muted} style={{ marginHorizontal: space.xl, marginTop: space.md }}>
            Plans for: {interests.join(', ')}
          </Txt>
        ) : null}
      </View>
    ),
  });
}

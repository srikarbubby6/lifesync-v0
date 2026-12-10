/**
 * Assistant Home (PRD step 04): upcoming events + a text composer.
 * F05 input, F06–F08 understanding and clarification, F09 confirmation, F12 schedule.
 * Suggestions stay in the assistant area; only confirmed plans appear in "Upcoming".
 */
import React, { useCallback, useState } from 'react';
import { Linking, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { AI_ERROR_COPY, AIErrorKind, getProvider } from '@/ai/client';
import { MAX_MESSAGE_LENGTH } from '@/ai/schema';
import { listReminders, listUpcomingEvents } from '@/data/repos';
import type { Event, ReminderStatus } from '@/domain/models';
import { applyAnswer, evaluateDraft, Outcome, QuestionField } from '@/domain/proposal';
import { addDays, formatDateShort, formatTime12, toLocalDate, toLocalTime } from '@/domain/time';
import { analyzeMessage, confirmDisplayedProposal, discardProposal, persistOutcome } from '@/services/assistant';
import { useApp } from '@/state/AppProvider';
import { draftStore, useCurrentOutcome } from '@/state/draftStore';
import { ClarifyCard } from '@/ui/assistant/ClarifyCard';
import { ProposalCard } from '@/ui/assistant/ProposalCard';
import { AppButton, AppTextInput, ChipRow, ChoiceChip, Notice, Row, Screen, Section, Spinner, StatusPill, Txt } from '@/ui/components';
import { useAppTheme } from '@/ui/theme/ThemeProvider';
import { space } from '@/ui/theme/tokens';

type Banner = { tone: 'info' | 'warning' | 'danger'; title: string; body?: string; action?: 'retry' | 'settings' } | null;
interface Upcoming extends Event {
  reminderStatus: ReminderStatus | null;
}

export default function Home() {
  const app = useApp();
  const { db, session, profile, port } = app;
  const t = useAppTheme();
  const router = useRouter();
  const outcome = useCurrentOutcome();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [banner, setBanner] = useState<Banner>(null);
  const [lastError, setLastError] = useState<AIErrorKind | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [events, setEvents] = useState<Upcoming[] | null>(null);

  const userId = session!.userId;
  const zone = profile!.timeZone;

  const loadEvents = useCallback(async () => {
    const list = await listUpcomingEvents(db, userId, Date.now());
    const withStatus = await Promise.all(
      list.map(async (e) => {
        const rs = await listReminders(db, userId, e.eventId);
        const upcoming = rs.filter((r) => r.triggerInstant > Date.now());
        const status: ReminderStatus | null = upcoming.length === 0 ? null : upcoming.every((r) => r.status === 'scheduled') ? 'scheduled' : upcoming.some((r) => r.status === 'failed') ? 'failed' : 'pending';
        return { ...e, reminderStatus: status };
      }),
    );
    setEvents(withStatus);
  }, [db, userId]);

  useFocusEffect(
    useCallback(() => {
      loadEvents();
      app.refreshPermission();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [loadEvents]),
  );

  const show = async (o: Outcome | null) => {
    if (o) await persistOutcome(db, userId, o, Date.now());
    draftStore.set(o);
  };

  async function submit(text = input) {
    setBanner(null);
    setNote(null);
    setLastError(null);
    setBusy(true);
    draftStore.set(null);
    const res = await analyzeMessage({ db, provider: getProvider(), userId, accessToken: session!.accessToken, profile: profile!, text, now: Date.now() });
    setBusy(false);
    if (!res.ok) {
      if (res.error === 'unauthorized') return app.signOut('expired');
      setLastError(res.error);
      return; // input is preserved for retry
    }
    draftStore.set(res.outcome);
  }

  function answer(field: QuestionField, a: { value?: string; text?: string }) {
    if (outcome?.kind !== 'clarify') return;
    const next = applyAnswer(outcome.draft, field, a, Date.now());
    if (next.kind === 'dismissed') {
      discardProposal(db, userId, outcome.draft.draftId);
      draftStore.set(next);
      return;
    }
    show(next);
  }

  async function discard() {
    if (outcome && (outcome.kind === 'clarify' || outcome.kind === 'proposal')) await discardProposal(db, userId, outcome.draft.draftId);
    draftStore.set(null);
    setNote(null);
    setBanner({ tone: 'info', title: 'Discarded', body: 'Nothing was saved.' });
  }

  async function confirm() {
    if (outcome?.kind !== 'proposal' || confirming) return;
    setConfirming(true);
    const now = Date.now();
    const res = await confirmDisplayedProposal(db, port, userId, outcome.proposal, now);
    if (!res.ok) {
      setConfirming(false);
      if (res.reason === 'stale' || res.reason === 'stale_revision') {
        // Re-check and show the refreshed proposal; the user must look at it again.
        const refreshed = evaluateDraft({ ...outcome.draft, revision: outcome.draft.revision + 1 }, now);
        await show(refreshed);
        setNote('This suggestion was out of date. Check the details, then confirm again.');
        return;
      }
      setBanner({ tone: 'danger', title: "Couldn't save this plan", body: 'Nothing was saved. Try checking the message again.' });
      draftStore.set(null);
      return;
    }
    // Ask for notification permission in context, right after the first confirmation.
    let permission = res.reminders?.permission ?? app.permission;
    if (permission === 'undetermined') {
      permission = await app.requestNotificationPermission();
    }
    setConfirming(false);
    setInput('');
    setNote(null);
    draftStore.set(null);
    await loadEvents();
    const when = `${formatDateShort(toLocalDate(res.event.startInstant, res.event.timeZone))}, ${formatTime12(toLocalTime(res.event.startInstant, res.event.timeZone))}`;
    if (permission === 'granted') setBanner({ tone: 'info', title: `Saved: ${res.event.title}`, body: `${when}. Reminders are set.` });
    else setBanner({ tone: 'warning', title: `Saved: ${res.event.title}`, body: `${when}. Notifications are off, so reminders can't alert you.`, action: 'settings' });
  }

  const today = toLocalDate(Date.now(), zone);
  const groupLabel = (e: Event) => {
    const d = toLocalDate(e.startInstant, e.timeZone);
    return d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : formatDateShort(d);
  };
  const groups = (events ?? []).reduce<Record<string, Upcoming[]>>((acc, e) => {
    (acc[groupLabel(e)] ??= []).push(e);
    return acc;
  }, {});
  const greeting = profile?.preferredName ? `Hi ${profile.preferredName}.` : 'Hi.';
  const matching =
    outcome?.kind === 'unsupported_change'
      ? (events ?? []).filter((e) => input.toLowerCase().split(/\W+/).some((w) => w.length > 2 && e.title.toLowerCase().includes(w)))
      : [];

  return (
    <Screen>
      <View style={{ marginHorizontal: space.lg, marginTop: space.md }}>
        <Txt kind="body" color={t.c.muted}>
          {greeting} What's the plan?
        </Txt>
        <AppTextInput
          label="Message"
          placeholder="Paste a plan from any message, e.g. “Cricket tomorrow at 6 AM”"
          value={input}
          onChangeText={(v) => {
            setInput(v);
            setLastError(null);
          }}
          multiline
          maxLength={MAX_MESSAGE_LENGTH + 50}
          style={{ marginTop: space.md }}
          helper={input.length > MAX_MESSAGE_LENGTH * 0.8 ? `${input.length}/${MAX_MESSAGE_LENGTH}` : undefined}
          error={lastError ? AI_ERROR_COPY[lastError] : null}
          editable={!busy}
        />
        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
          <AppButton label={lastError && lastError !== 'empty' && lastError !== 'too_long' ? 'Try again' : 'Check plan'} onPress={() => submit()} loading={busy} disabled={!input.trim()} style={{ flex: 1 }} />
          {input ? <AppButton label="Clear" variant="text" onPress={() => { setInput(''); setLastError(null); draftStore.set(null); }} /> : null}
        </View>
        <Txt kind="footnote" color={t.c.muted} style={{ marginTop: space.sm }}>
          LifeSync only reads what you paste here. It never reads your chats.
        </Txt>
      </View>

      {busy ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, margin: space.lg }} accessibilityLiveRegion="polite">
          <Spinner />
          <Txt kind="subhead" color={t.c.muted}>Reading your message…</Txt>
        </View>
      ) : null}

      {banner ? (
        <View style={{ marginHorizontal: space.lg, marginTop: space.lg }}>
          <Notice
            tone={banner.tone}
            title={banner.title}
            body={banner.body}
            actionLabel={banner.action === 'settings' ? 'Open Settings' : undefined}
            onAction={banner.action === 'settings' ? () => Linking.openSettings() : undefined}
          />
        </View>
      ) : null}

      {outcome?.kind === 'no_event' ? (
        <View style={{ marginHorizontal: space.lg, marginTop: space.lg }}>
          <Notice
            title={outcome.reason === 'past' ? 'That already happened' : 'No upcoming plan found'}
            body={outcome.reason === 'past' ? 'It sounds like something in the past, so nothing was saved.' : 'This reads like an ordinary message, so nothing was saved.'}
          />
        </View>
      ) : null}

      {outcome?.kind === 'dismissed' ? (
        <View style={{ marginHorizontal: space.lg, marginTop: space.lg }}>
          <Notice title="Okay, not now" body="Nothing was saved. Paste it again when the plan is firm." />
        </View>
      ) : null}

      {outcome?.kind === 'unsupported_change' ? (
        <View style={{ marginHorizontal: space.lg, marginTop: space.lg }}>
          <Notice
            tone="warning"
            title="I can't change or cancel plans automatically yet"
            body={matching.length ? 'Open the plan below to edit or delete it yourself.' : 'Open the plan from Upcoming to edit or delete it yourself. Nothing new was created.'}
          />
          {matching.map((e) => (
            <AppButton key={e.eventId} label={`Review ${e.title}`} variant="tonal" onPress={() => router.push(`/event/${e.eventId}`)} style={{ marginTop: space.sm }} />
          ))}
        </View>
      ) : null}

      {outcome?.kind === 'choose' ? (
        <View style={{ marginHorizontal: space.lg, marginTop: space.lg }}>
          <Txt kind="body">I found more than one plan. Which one should I set up first?</Txt>
          <View style={{ marginTop: space.md }}>
            <ChipRow>
              {outcome.options.map((o) => (
                <ChoiceChip key={o} label={o} onPress={() => submit(o)} />
              ))}
            </ChipRow>
          </View>
        </View>
      ) : null}

      {outcome?.kind === 'clarify' ? (
        <ClarifyCard key={`${outcome.draft.draftId}-${outcome.draft.revision}`} question={outcome.question} draftTitle={outcome.draft.title} onAnswer={(a) => answer(outcome.question.field, a)} onDiscard={discard} />
      ) : null}

      {outcome?.kind === 'proposal' ? (
        <ProposalCard proposal={outcome.proposal} onConfirm={confirm} onEdit={() => router.push('/proposal-edit')} onDiscard={discard} confirming={confirming} note={note} />
      ) : null}

      {app.permission === 'denied' && (events ?? []).some((e) => e.reminderStatus === 'pending') ? (
        <View style={{ marginHorizontal: space.lg, marginTop: space.lg }}>
          <Notice tone="warning" title="Reminders are off" body="Your plans are saved, but notifications are turned off for LifeSync." actionLabel="Open Settings" onAction={() => Linking.openSettings()} />
        </View>
      ) : null}

      {events === null ? null : events.length === 0 ? (
        <Section title="Upcoming">
          <View style={{ padding: space.xl, alignItems: 'center' }}>
            <Txt kind="headline">No plans yet</Txt>
            <Txt kind="subhead" color={t.c.muted} style={{ textAlign: 'center', marginTop: space.xs }}>
              Paste a message with a plan above. You'll see it here once you confirm it.
            </Txt>
          </View>
        </Section>
      ) : (
        Object.entries(groups).map(([label, list]) => (
          <Section key={label} title={label === 'Today' || label === 'Tomorrow' ? label : label}>
            {list.map((e, i) => (
              <Row
                key={e.eventId}
                title={e.title}
                subtitle={formatTime12(toLocalTime(e.startInstant, e.timeZone)) + (e.location ? ` · ${e.location}` : '')}
                onPress={() => router.push(`/event/${e.eventId}`)}
                right={e.reminderStatus ? <View style={{ marginLeft: space.sm }}><StatusPill status={e.reminderStatus} /></View> : null}
                last={i === list.length - 1}
              />
            ))}
          </Section>
        ))
      )}
    </Screen>
  );
}

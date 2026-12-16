/**
 * LifeSync chat: make plans by chatting, and ask about your schedule.
 *
 * - Plans (F05–F09): the message goes to the AI service; follow-up questions arrive as chat
 *   replies with tap-to-answer chips (or type an answer); the plan card's Confirm is the only
 *   thing that saves. Nothing is saved or changed without it.
 * - Schedule questions ("What's on Friday?"): answered on the phone from saved plans; the
 *   calendar is never sent to the AI (F04 data minimisation).
 * - Changing or deleting plans by chat is V1; for now the reply links to the plan to edit it.
 */
import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, type ScrollViewInstance, TextInput, View, type ViewInstance } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AI_ERROR_COPY, AIErrorKind, getProvider } from '@/ai/client';
import { MAX_MESSAGE_LENGTH } from '@/ai/schema';
import { typedAnswer } from '@/domain/chatAnswer';
import { applyAnswer, evaluateDraft, Outcome } from '@/domain/proposal';
import { answerScheduleQuery, parseScheduleQuery } from '@/domain/scheduleQuery';
import { formatDateShort, formatTime12, toLocalDate, toLocalTime } from '@/domain/time';
import { analyzeMessage, confirmDisplayedProposal, discardProposal, persistOutcome } from '@/services/assistant';
import { useApp } from '@/state/AppProvider';
import { draftStore, useCurrentOutcome } from '@/state/draftStore';
import { UpcomingEvent, useUpcoming } from '@/state/useUpcoming';
import { ProposalCard } from '@/ui/assistant/ProposalCard';
import { Icon, Spinner, Txt, webNoOutline } from '@/ui/components';
import { PlanRow } from '@/ui/PlanRow';
import { useAppTheme } from '@/ui/theme/ThemeProvider';
import { radius, space } from '@/ui/theme/tokens';
import { IOS, IS_WEB, MAX_CONTENT_WIDTH } from '@/ui/platform';
import { showAlert } from '@/ui/alert';

type Link = { label: string; to: string };
type Msg =
  | { id: number; from: 'user'; text: string }
  | {
      id: number;
      from: 'ai';
      text: string;
      events?: UpcomingEvent[];
      local?: boolean;
      links?: Link[];
      retry?: string;
    };

const EXAMPLES = ['Cricket tomorrow at 6', "What's on Friday?", 'Am I free tomorrow evening?'];

export default function Chat() {
  const app = useApp();
  const { db, session, profile, port } = app;
  const t = useAppTheme();
  const router = useRouter();
  const outcome = useCurrentOutcome();
  const { events, reload } = useUpcoming();
  // Where this screen starts on the display (below the header, or under it if the header is see-through):
  // the keyboard is measured from there, so the message box always sits right above it.
  const frameRef = useRef<ViewInstance>(null);
  const [frameTop, setFrameTop] = useState(0);
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollViewInstance>(null);
  const seq = useRef(0);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const userId = session!.userId;
  const zone = profile!.timeZone;

  // Leaving the chat drops an unconfirmed suggestion: nothing is saved without Confirm.
  useEffect(
    () => () => {
      const o = draftStore.get();
      if (o && (o.kind === 'clarify' || o.kind === 'proposal')) discardProposal(db, userId, o.draft.draftId);
      draftStore.set(null);
    },
    [db, userId],
  );

  const add = (m: Omit<Msg, 'id'>) => setMsgs((list) => [...list, { ...m, id: ++seq.current } as Msg]);
  const say = (text: string, extra: Partial<Extract<Msg, { from: 'ai' }>> = {}) => add({ from: 'ai', text, ...extra });

  const show = async (o: Outcome | null) => {
    if (o) await persistOutcome(db, userId, o, Date.now());
    draftStore.set(o);
  };

  /** Turns a finished outcome into a plain chat reply; open questions and plans stay live below. */
  function reply(o: Outcome, text: string) {
    if (o.kind === 'no_event') {
      draftStore.set(null);
      say(
        o.reason === 'past'
          ? "That sounds like it already happened, so I didn't save anything."
          : "That reads like an ordinary message, so I didn't save anything. Tell me a plan, like “Dinner Friday at 8”, or ask about your schedule.",
      );
    } else if (o.kind === 'unsupported_change') {
      draftStore.set(null);
      const words = text
        .toLowerCase()
        .split(/\W+/)
        .filter((w) => w.length > 2);
      const match = (events ?? []).filter((e) => words.some((w) => e.title.toLowerCase().includes(w)));
      say(
        match.length
          ? 'Changing or deleting plans by chat is coming in V1. For now, open the plan and change it there:'
          : 'Changing or deleting plans by chat is coming in V1. For now, open the plan in Upcoming and change it there.',
        {
          links: match.length
            ? match.slice(0, 3).map((e) => ({
                label: `Open ${e.title}`,
                to: `/event/${e.eventId}`,
              }))
            : [{ label: 'Open Upcoming', to: '/upcoming' }],
        },
      );
    } else if (o.kind === 'dismissed') {
      draftStore.set(null);
      say('Okay, not now. Nothing was saved. Tell me again when the plan is firm.');
    }
  }

  async function send(raw = input) {
    const text = raw.trim();
    if (!text || busy) return;
    setInput('');
    add({ from: 'user', text });
    setNote(null);
    const now = Date.now();

    // 1. A reply to the open question.
    if (outcome?.kind === 'clarify') {
      const a = typedAnswer(outcome.question, text);
      if (a) return answer(a, null);
    }

    // 2. A question about the schedule: answered here, nothing goes to the AI.
    const q = parseScheduleQuery(text, toLocalDate(now, zone));
    if (q) {
      const list = (await reload()) ?? events ?? [];
      const ans = answerScheduleQuery(q, list, toLocalDate(now, zone), now);
      say(ans.text, { events: ans.events as UpcomingEvent[], local: true });
      return;
    }

    // 3. A plan (or anything else): the AI reads it.
    if (outcome && (outcome.kind === 'clarify' || outcome.kind === 'proposal')) await discardProposal(db, userId, outcome.draft.draftId);
    draftStore.set(null);
    setBusy(true);
    const res = await analyzeMessage({
      db,
      provider: getProvider(),
      userId,
      accessToken: session!.accessToken,
      profile: profile!,
      text,
      now,
    });
    setBusy(false);
    if (!res.ok) {
      if (res.error === 'unauthorized') return app.signOut('expired');
      return say(AI_ERROR_COPY[res.error as AIErrorKind], {
        retry: res.error === 'empty' || res.error === 'too_long' ? undefined : text,
      });
    }
    if (res.outcome.kind === 'choose') return draftStore.set(res.outcome);
    if (res.outcome.kind === 'clarify' || res.outcome.kind === 'proposal') return draftStore.set(res.outcome);
    reply(res.outcome, text);
  }

  function answer(a: { value?: string; text?: string }, label: string | null) {
    if (outcome?.kind !== 'clarify') return;
    if (label) add({ from: 'user', text: label });
    const next = applyAnswer(outcome.draft, outcome.question.field, a, Date.now());
    if (next.kind === 'dismissed') {
      discardProposal(db, userId, outcome.draft.draftId);
      return reply(next, '');
    }
    show(next);
  }

  async function discard() {
    if (outcome && (outcome.kind === 'clarify' || outcome.kind === 'proposal')) await discardProposal(db, userId, outcome.draft.draftId);
    draftStore.set(null);
    add({ from: 'user', text: 'Discard' });
    say('Discarded. Nothing was saved.');
  }

  async function confirm() {
    if (outcome?.kind !== 'proposal' || confirming) return;
    setConfirming(true);
    const now = Date.now();
    const res = await confirmDisplayedProposal(db, port, userId, outcome.proposal, now);
    if (!res.ok) {
      setConfirming(false);
      if (res.reason === 'stale' || res.reason === 'stale_revision') {
        await show(evaluateDraft({ ...outcome.draft, revision: outcome.draft.revision + 1 }, now));
        setNote('This suggestion was out of date. Check the details, then confirm again.');
        return;
      }
      draftStore.set(null);
      return say("I couldn't save this plan. Nothing was saved. Try sending it again.");
    }
    let permission = res.reminders?.permission ?? app.permission;
    if (permission === 'undetermined') permission = await app.requestNotificationPermission();
    setConfirming(false);
    draftStore.set(null);
    await reload();
    const when = `${formatDateShort(toLocalDate(res.event.startInstant, res.event.timeZone))}, ${formatTime12(toLocalTime(res.event.startInstant, res.event.timeZone))}`;
    add({ from: 'user', text: 'Confirm' });
    say(
      permission === 'granted'
        ? `Saved: ${res.event.title}, ${when}. Reminders are set.`
        : `Saved: ${res.event.title}, ${when}. Notifications are off for LifeSync, so reminders can't alert you. You can turn them on in Settings.`,
      { links: [{ label: 'View in Upcoming', to: '/upcoming' }] },
    );
  }

  const follow = (to: string) => router.push(to as never);

  // Bubbles ------------------------------------------------------------------
  const userBubble = (text: string, key: React.Key) => (
    <View
      key={key}
      style={{
        alignSelf: 'flex-end',
        maxWidth: '82%',
        backgroundColor: t.c.primary,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 18,
        borderBottomRightRadius: 6,
      }}
    >
      <Txt kind="body" color={t.c.onPrimary}>
        {text}
      </Txt>
    </View>
  );
  const aiRow = (key: React.Key, children: React.ReactNode, extra?: React.ReactNode) => (
    <View
      key={key}
      style={{
        flexDirection: 'row',
        gap: space.sm,
        alignItems: 'flex-start',
        maxWidth: '94%',
      }}
    >
      <View
        accessible={false}
        style={{
          width: 28,
          height: 28,
          borderRadius: 14,
          backgroundColor: t.c.primaryContainer,
          alignItems: 'center',
          justifyContent: 'center',
          marginTop: 2,
        }}
      >
        <Icon name="sparkle" size={14} color={t.c.onPrimaryContainer} />
      </View>
      <View style={{ flex: 1, gap: space.sm }}>
        <View
          style={{
            alignSelf: 'flex-start',
            backgroundColor: t.c.cardBg,
            borderWidth: 1,
            borderColor: t.c.separator,
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: 18,
            borderBottomLeftRadius: 6,
          }}
        >
          {children}
        </View>
        {extra}
      </View>
    </View>
  );
  const chip = (label: string, onPress: () => void, filled = false, key?: React.Key) => (
    <Pressable
      key={key ?? label}
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        minHeight: IOS ? 36 : 40,
        paddingHorizontal: 14,
        borderRadius: IOS ? radius.pill : radius.sm,
        justifyContent: 'center',
        backgroundColor: filled ? t.c.primary : t.c.cardBg,
        borderWidth: 1,
        borderColor: filled ? t.c.primary : t.c.separator,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Txt kind="label" color={filled ? t.c.onPrimary : t.c.onPrimaryContainer}>
        {label}
      </Txt>
    </Pressable>
  );
  const localNote = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Icon name="info" size={13} color={t.c.muted} />
      <Txt kind="caption" color={t.c.muted}>
        Answered from plans on this phone
      </Txt>
    </View>
  );

  const greeting = profile?.preferredName ? `Hi ${profile.preferredName}.` : 'Hi.';
  const clarify = outcome?.kind === 'clarify' ? outcome : null;
  const placeholder = clarify ? (clarify.question.placeholder ?? 'Type your answer') : 'Message LifeSync';

  const started = msgs.length > 0 || !!outcome || busy;
  const column = {
    width: '100%' as const,
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center' as const,
  };

  return (
    <View ref={frameRef} style={{ flex: 1, backgroundColor: t.c.screenBg }} onLayout={() => frameRef.current?.measureInWindow((_x: number, y: number) => setFrameTop(y))}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={frameTop}>
        <Stack.Screen
          options={{
            headerTransparent: false,
            headerStyle: { backgroundColor: t.c.screenBg },
            headerTitle: () => (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="sparkle" size={16} color={t.c.primary} />
                <Txt kind="headline">LifeSync</Txt>
              </View>
            ),
          }}
        />
        <ScrollView
          ref={scroll}
          style={{ flex: 1 }}
          contentContainerStyle={[{ padding: space.lg, gap: space.md, flexGrow: 1 }, column]}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          // Only follow new messages; the empty chat stays still so its greeting never slides away.
          onContentSizeChange={() => started && scroll.current?.scrollToEnd({ animated: true })}
        >
          {!started ? (
            <View
              style={{
                flex: 1,
                alignItems: 'center',
                justifyContent: 'center',
                paddingVertical: space.xl,
                paddingHorizontal: space.md,
              }}
            >
              <View
                accessible={false}
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 28,
                  backgroundColor: t.c.primaryContainer,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: space.lg,
                }}
              >
                <Icon name="sparkle" size={26} color={t.c.onPrimaryContainer} />
              </View>
              <Txt kind="title" accessibilityRole="header" style={{ textAlign: 'center' }}>
                {greeting.replace(/\.$/, '')}
              </Txt>
              <Txt kind="body" color={t.c.muted} style={{ textAlign: 'center', marginTop: space.sm }}>
                Tell me a plan, or ask about your schedule.
              </Txt>
              <Txt
                kind="footnote"
                color={t.c.muted}
                style={{
                  textAlign: 'center',
                  marginTop: space.lg,
                  maxWidth: 320,
                }}
              >
                I only use what you type here and the plans on this phone. Nothing is saved or changed until you confirm.
              </Txt>
            </View>
          ) : (
            aiRow('hello', <Txt kind="body">{greeting} Tell me a plan, or ask about your schedule.</Txt>)
          )}

          {msgs.map((m) =>
            m.from === 'user'
              ? userBubble(m.text, m.id)
              : aiRow(
                  m.id,
                  <Txt kind="body">{m.text}</Txt>,
                  m.events?.length || m.links?.length || m.retry || m.local ? (
                    <>
                      {m.events?.length ? (
                        <View
                          style={{
                            backgroundColor: t.c.cardBg,
                            borderRadius: IOS ? 12 : radius.md,
                            borderWidth: 1,
                            borderColor: t.c.separator,
                            overflow: 'hidden',
                          }}
                        >
                          {m.events.map((e, i) => (
                            <PlanRow key={e.eventId} event={e} onPress={() => router.push(`/event/${e.eventId}`)} last={i === m.events!.length - 1} />
                          ))}
                        </View>
                      ) : null}
                      {m.links?.length ? (
                        <View
                          style={{
                            flexDirection: 'row',
                            flexWrap: 'wrap',
                            gap: space.sm,
                          }}
                        >
                          {m.links.map((l) => chip(l.label, () => follow(l.to)))}
                        </View>
                      ) : null}
                      {m.retry ? <View style={{ flexDirection: 'row' }}>{chip('Try again', () => send(m.retry))}</View> : null}
                      {m.local ? localNote : null}
                    </>
                  ) : null,
                ),
          )}

          {busy
            ? aiRow(
                'busy',
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: space.sm,
                  }}
                  accessibilityLiveRegion="polite"
                >
                  <Spinner />
                  <Txt kind="body" color={t.c.muted}>
                    Reading your message…
                  </Txt>
                </View>,
              )
            : null}

          {outcome?.kind === 'choose'
            ? aiRow(
                'choose',
                <Txt kind="body">I found more than one plan. Which one should I set up first?</Txt>,
                <View
                  style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    gap: space.sm,
                  }}
                >
                  {outcome.options.map((o) => chip(o, () => send(o)))}
                </View>,
              )
            : null}

          {clarify
            ? aiRow(
                `q-${clarify.draft.draftId}-${clarify.draft.revision}`,
                <>
                  {clarify.draft.title ? (
                    <Txt kind="footnote" color={t.c.muted}>
                      {clarify.draft.title}
                    </Txt>
                  ) : null}
                  <Txt kind="body" accessibilityLiveRegion="polite">
                    {clarify.question.prompt}
                  </Txt>
                  {clarify.question.error ? (
                    <Txt kind="subhead" color={t.c.danger} style={{ marginTop: 4 }}>
                      {clarify.question.error}
                    </Txt>
                  ) : null}
                </>,
                <View
                  style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    gap: space.sm,
                  }}
                >
                  {clarify.question.choices.map((c, i) => chip(c.label, () => answer({ value: c.value }, c.label), i === 0 && clarify.question.choices.length > 1, c.value))}
                  {chip('Discard', discard, false, 'discard')}
                </View>,
              )
            : null}

          {outcome?.kind === 'proposal'
            ? aiRow(
                `p-${outcome.draft.draftId}-${outcome.draft.revision}`,
                <Txt kind="body">Here's the plan. Nothing is saved yet.</Txt>,
                <ProposalCard
                  proposal={outcome.proposal}
                  onConfirm={confirm}
                  onEdit={() => router.push('/proposal-edit')}
                  onDiscard={discard}
                  confirming={confirming}
                  note={note}
                  style={{ marginHorizontal: 0, marginTop: 0 }}
                />,
              )
            : null}

          {!started ? (
            <View>
              <Txt kind="footnote" color={t.c.muted} style={{ marginBottom: space.sm }}>
                Try one
              </Txt>
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  gap: space.sm,
                }}
              >
                {EXAMPLES.map((e) => chip(e, () => send(e)))}
              </View>
            </View>
          ) : null}
        </ScrollView>

        <View
          style={{
            backgroundColor: t.c.screenBg,
            borderTopWidth: 0.5,
            borderTopColor: t.c.separator,
          }}
        >
          <View
            style={[
              {
                flexDirection: 'row',
                alignItems: 'flex-end',
                gap: space.sm,
                paddingHorizontal: space.md,
                paddingTop: space.sm,
                paddingBottom: Math.max(insets.bottom, space.sm),
              },
              column,
            ]}
          >
            <Pressable
              onPress={() => showAlert('Voice input is coming in V1', "It needs a custom app build, so it can't run in Expo Go yet. For now, type or paste your plan.")}
              accessibilityRole="button"
              accessibilityLabel="Speak your plan (coming in V1)"
              hitSlop={4}
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: t.c.primaryContainer,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="mic" size={18} color={t.c.onPrimaryContainer} />
            </Pressable>
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder={placeholder}
              placeholderTextColor={t.c.muted}
              accessibilityLabel={placeholder}
              multiline
              {...(IS_WEB ? { numberOfLines: 1 } : {})}
              maxLength={MAX_MESSAGE_LENGTH + 50}
              style={{
                flex: 1,
                minHeight: 40,
                maxHeight: 120,
                paddingHorizontal: 14,
                paddingTop: 10,
                paddingBottom: 10,
                borderRadius: 20,
                borderWidth: 1,
                borderColor: t.c.separator,
                backgroundColor: t.c.cardBg,
                color: t.c.ink,
                fontSize: IOS ? 17 : 16,
                ...webNoOutline,
              }}
              editable={!busy}
            />
            <Pressable
              onPress={() => send()}
              disabled={!input.trim() || busy}
              accessibilityRole="button"
              accessibilityLabel="Send"
              hitSlop={4}
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: t.c.primary,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: !input.trim() || busy ? 0.4 : 1,
              }}
            >
              <Icon name="send" size={20} color={t.c.onPrimary} />
            </Pressable>
          </View>
        </View>
        {input.length > MAX_MESSAGE_LENGTH * 0.8 ? (
          <Txt
            kind="caption"
            color={input.length > MAX_MESSAGE_LENGTH ? t.c.danger : t.c.muted}
            style={{
              position: 'absolute',
              right: space.lg,
              bottom: Math.max(insets.bottom, space.sm) + 48,
            }}
          >
            {input.length}/{MAX_MESSAGE_LENGTH}
          </Txt>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}

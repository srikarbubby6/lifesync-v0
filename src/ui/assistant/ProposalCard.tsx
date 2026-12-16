/**
 * F09 Interactive user confirmation: shows exactly what will be saved — title, exact date,
 * time with zone, optional details and each reminder — with Confirm, Edit and Discard.
 * The card is clearly marked as a suggestion until confirmed.
 */
import React from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import { IOS } from '@/ui/platform';
import { offsetLabel } from '@/domain/models';
import type { Proposal } from '@/domain/proposal';
import { formatDateLong, formatTime12, toLocalTime, zoneLabel } from '@/domain/time';
import { AppButton, Icon, Txt } from '@/ui/components';
import { useAppTheme } from '@/ui/theme/ThemeProvider';
import { radius, space } from '@/ui/theme/tokens';

export function ProposalCard({
  proposal,
  onConfirm,
  onEdit,
  onDiscard,
  confirming,
  note,
  style,
}: {
  proposal: Proposal;
  onConfirm: () => void;
  onEdit: () => void;
  onDiscard: () => void;
  confirming?: boolean;
  note?: string | null;
  /** Overrides the page margins, e.g. inside a chat reply. */
  style?: StyleProp<ViewStyle>;
}) {
  const t = useAppTheme();
  const zone = zoneLabel(proposal.timeZone, proposal.startInstant);
  const line = (icon: 'calendar' | 'clock' | 'location' | 'bell', text: string, muted?: boolean) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.md }}>
      <Icon name={icon} size={18} color={muted ? t.c.muted : t.c.primary} />
      <Txt kind="body" color={muted ? t.c.muted : t.c.ink} style={{ flex: 1 }}>
        {text}
      </Txt>
    </View>
  );
  return (
    <View
      style={[
        {
          marginHorizontal: space.lg,
          marginTop: space.lg,
          padding: space.lg,
          borderRadius: IOS ? radius.md : radius.lg,
          backgroundColor: t.c.cardBg,
          borderWidth: 1,
          borderColor: t.c.primary,
        },
        style,
      ]}
      accessibilityLabel={`Suggested plan: ${proposal.title}, ${formatDateLong(proposal.date)} at ${formatTime12(proposal.time)}. Not saved yet.`}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Icon name="sparkle" size={16} color={t.c.primary} />
        <Txt kind="footnote" color={t.c.primary} style={{ fontWeight: '600' }}>
          Suggested plan · not saved yet
        </Txt>
      </View>
      <Txt kind="title" style={{ marginTop: space.sm }}>
        {proposal.title}
      </Txt>
      {line('calendar', formatDateLong(proposal.date))}
      {line('clock', `${formatTime12(proposal.time)} ${zone}${proposal.durationMinutes ? ` · ${proposal.durationMinutes} min` : ''}`)}
      {proposal.location ? line('location', proposal.location) : null}
      <View style={{ height: 1, backgroundColor: t.c.separator, marginTop: space.lg }} />
      <Txt kind="footnote" color={t.c.muted} style={{ marginTop: space.md }}>
        Reminders
      </Txt>
      {proposal.reminders.length === 0 ? line('bell', 'No reminders', true) : null}
      {proposal.reminders.map((r) =>
        r.schedulable
          ? line('bell', `${formatTime12(toLocalTime(r.triggerInstant, proposal.timeZone))} · ${offsetLabel(r.offsetMinutes)}`)
          : line('bell', `${offsetLabel(r.offsetMinutes)} · time has passed`, true),
      )}
      {note ? (
        <Txt kind="subhead" color={t.c.warning} style={{ marginTop: space.md }}>
          {note}
        </Txt>
      ) : null}
      <View style={{ marginTop: space.xl, gap: space.sm }}>
        <AppButton label="Confirm" onPress={onConfirm} loading={confirming} accessibilityHint="Saves this plan and sets its reminders" />
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <AppButton label="Edit" onPress={onEdit} variant="tonal" style={{ flex: 1 }} disabled={confirming} />
          <AppButton label="Discard" onPress={onDiscard} variant="text" style={{ flex: 1 }} disabled={confirming} accessibilityHint="Nothing will be saved" />
        </View>
      </View>
    </View>
  );
}

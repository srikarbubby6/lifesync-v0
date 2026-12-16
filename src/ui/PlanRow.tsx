/** One confirmed plan in a list: title, time and the next reminder (Today, Upcoming, chat answers). */
import React from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { TouchableRipple } from 'react-native-paper';
import { offsetLabel } from '@/domain/models';
import { formatTime12, toLocalTime } from '@/domain/time';
import type { UpcomingEvent } from '@/state/useUpcoming';
import { Icon, StatusPill, Txt } from './components';
import { useAppTheme } from './theme/ThemeProvider';
import { space } from './theme/tokens';

const IOS = Platform.OS === 'ios';

export function PlanRow({ event, onPress, last }: { event: UpcomingEvent; onPress: () => void; last?: boolean }) {
  const t = useAppTheme();
  const time = formatTime12(toLocalTime(event.startInstant, event.timeZone));
  const warn = event.reminderStatus && event.reminderStatus !== 'scheduled';
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: IOS ? 60 : 72, paddingHorizontal: space.lg, paddingVertical: space.sm + 2, gap: space.md }}>
      <View style={{ flex: 1 }}>
        <Txt kind="body" numberOfLines={2}>
          {event.title}
        </Txt>
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: space.md, rowGap: 2, marginTop: 3 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name="clock" size={13} color={t.c.primary} />
            <Txt kind="footnote" color={t.c.primary} style={{ fontWeight: '600' }}>
              {time}
            </Txt>
          </View>
          {event.nextReminderOffset !== null && !warn ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Icon name="bell" size={13} color={t.c.muted} />
              <Txt kind="footnote" color={t.c.muted}>
                {offsetLabel(event.nextReminderOffset)}
              </Txt>
            </View>
          ) : null}
          {event.location ? (
            <Txt kind="footnote" color={t.c.muted} numberOfLines={1}>
              {event.location}
            </Txt>
          ) : null}
        </View>
      </View>
      {warn ? <StatusPill status={event.reminderStatus!} /> : null}
      {IOS ? <Icon name="chevron" size={13} color={`${t.c.muted}99`} /> : null}
    </View>
  );
  const sep = last ? null : <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.c.separator, marginLeft: space.lg }} />;
  const a11y = `${event.title}, ${time}${event.location ? `, ${event.location}` : ''}`;
  return (
    <>
      {IOS ? (
        <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y} style={({ pressed }) => ({ backgroundColor: pressed ? t.c.separator : 'transparent' })}>
          {body}
        </Pressable>
      ) : (
        <TouchableRipple onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y}>
          {body}
        </TouchableRipple>
      )}
      {sep}
    </>
  );
}

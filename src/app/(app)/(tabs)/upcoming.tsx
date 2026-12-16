/**
 * Upcoming tab (F12): a week strip (dots on days with plans; tap a day to see only that day)
 * and every confirmed, future plan grouped by day in time order.
 */
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { addDays, formatDateShort, LocalDate, toLocalDate, weekdayOf } from '@/domain/time';
import { useApp } from '@/state/AppProvider';
import { UpcomingEvent, useUpcoming } from '@/state/useUpcoming';
import { AppButton, Fab, Section, TabScreen, Txt } from '@/ui/components';
import { PlanRow } from '@/ui/PlanRow';
import { useAppTheme } from '@/ui/theme/ThemeProvider';
import { space } from '@/ui/theme/tokens';

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export default function Upcoming() {
  const app = useApp();
  const t = useAppTheme();
  const router = useRouter();
  const { events } = useUpcoming();
  const [picked, setPicked] = useState<LocalDate | null>(null);
  const today = toLocalDate(Date.now(), app.profile!.timeZone);
  const monday = addDays(today, -((weekdayOf(today) + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const dayOf = (e: UpcomingEvent) => toLocalDate(e.startInstant, e.timeZone);
  const busy = new Set((events ?? []).map(dayOf));
  const shown = (events ?? []).filter((e) => !picked || dayOf(e) === picked);
  const groups = shown.reduce<Record<string, UpcomingEvent[]>>((acc, e) => {
    (acc[dayOf(e)] ??= []).push(e);
    return acc;
  }, {});
  const label = (d: LocalDate) => (d === today ? `Today · ${formatDateShort(d)}` : d === addDays(today, 1) ? `Tomorrow · ${formatDateShort(d)}` : formatDateShort(d));
  const [y, m] = today.split('-').map(Number);

  return (
    <View style={{ flex: 1 }}>
      <TabScreen title="Upcoming" subtitle={`${MONTHS[m - 1]} ${y}`}>
        <View style={{ flexDirection: 'row', marginHorizontal: space.sm, marginTop: space.md }} accessibilityRole="tablist">
          {week.map((d, i) => {
            const selected = picked ? d === picked : d === today;
            const past = d < today;
            return (
              <Pressable
                key={d}
                onPress={() => setPicked(picked === d ? null : d)}
                disabled={past}
                accessibilityRole="tab"
                accessibilityState={{ selected: picked === d, disabled: past }}
                accessibilityLabel={`${formatDateShort(d)}${busy.has(d) ? ', has plans' : ''}`}
                style={{ flex: 1, alignItems: 'center', gap: 4, minHeight: 44, opacity: past ? 0.45 : 1 }}
              >
                <Txt kind="caption" color={t.c.muted}>
                  {LETTERS[i]}
                </Txt>
                <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? t.c.primary : 'transparent' }}>
                  <Txt kind="body" color={selected ? t.c.onPrimary : t.c.ink} style={{ fontWeight: selected ? '700' : '400' }}>
                    {Number(d.slice(8))}
                  </Txt>
                </View>
                <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: busy.has(d) ? t.c.primary : 'transparent' }} />
              </Pressable>
            );
          })}
        </View>

        {events === null ? null : shown.length === 0 ? (
          <Section title={picked ? label(picked) : 'Upcoming'}>
            <View style={{ padding: space.xl, alignItems: 'center' }}>
              <Txt kind="headline">{picked ? 'Nothing planned' : 'No plans yet'}</Txt>
              <Txt kind="subhead" color={t.c.muted} style={{ textAlign: 'center', marginTop: space.xs }}>
                Tap + and tell LifeSync your plan. You'll see it here once you confirm it.
              </Txt>
            </View>
          </Section>
        ) : (
          Object.entries(groups).map(([d, list]) => (
            <Section key={d} title={label(d)}>
              {list.map((e, i) => (
                <PlanRow key={e.eventId} event={e} onPress={() => router.push(`/event/${e.eventId}`)} last={i === list.length - 1} />
              ))}
            </Section>
          ))
        )}
        {picked ? <AppButton label="Show all plans" variant="text" onPress={() => setPicked(null)} style={{ alignSelf: 'center', marginTop: space.md }} /> : null}
      </TabScreen>
      <Fab onPress={() => router.push('/chat')} label="Add a plan" />
    </View>
  );
}

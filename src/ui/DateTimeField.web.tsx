/**
 * Web demo date and time fields: the browser's own date and time inputs (any minute of the day),
 * laid out like the phone rows. Values are wall-clock LocalDate/LocalTime in the plan's time zone.
 */
import React from 'react';
import { View } from 'react-native';
import { LocalDate, LocalTime } from '@/domain/time';
import { Icon, Txt } from '@/ui/components';
import { IOS } from '@/ui/platform';
import { useAppTheme } from '@/ui/theme/ThemeProvider';
import { radius, space } from '@/ui/theme/tokens';

const pad = (n: number) => String(n).padStart(2, '0');

export function DateTimeRows({
  date,
  time,
  onChange,
  minimumDate,
}: {
  date: LocalDate;
  time: LocalTime;
  onChange: (v: { date: LocalDate; time: LocalTime }) => void;
  minimumDate?: Date;
}) {
  const t = useAppTheme();
  const min = minimumDate ? `${minimumDate.getFullYear()}-${pad(minimumDate.getMonth() + 1)}-${pad(minimumDate.getDate())}` : undefined;
  const inputStyle: React.CSSProperties = {
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    fontSize: IOS ? 17 : 16,
    color: t.c.primary,
    background: t.c.primaryContainer,
    border: 'none',
    borderRadius: IOS ? 8 : radius.sm,
    padding: '6px 10px',
    colorScheme: t.dark ? 'dark' : 'light',
    minHeight: 34,
  };
  const row = (label: string, icon: 'calendar' | 'clock', input: React.ReactNode, last?: boolean) => (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg, minHeight: IOS ? 52 : 56 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          {!IOS ? <Icon name={icon} color={t.c.primary} /> : null}
          <Txt kind="body">{label}</Txt>
        </View>
        {input}
      </View>
      {!last ? <View style={{ height: 0.5, backgroundColor: t.c.separator, marginLeft: space.lg }} /> : null}
    </>
  );
  return (
    <>
      {row(
        'Date',
        'calendar',
        React.createElement('input', {
          type: 'date',
          value: date,
          min,
          'aria-label': 'Date',
          style: inputStyle,
          onChange: (e: { target: { value: string } }) => e.target.value && onChange({ date: e.target.value as LocalDate, time }),
        }),
      )}
      {row(
        'Time',
        'clock',
        React.createElement('input', {
          type: 'time',
          step: 60,
          value: time,
          'aria-label': 'Time',
          style: inputStyle,
          onChange: (e: { target: { value: string } }) => e.target.value && onChange({ date, time: e.target.value.slice(0, 5) as LocalTime }),
        }),
        true,
      )}
    </>
  );
}

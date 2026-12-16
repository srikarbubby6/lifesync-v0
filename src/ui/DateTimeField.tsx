/**
 * Native date and time pickers: iOS compact pickers (HIG) inline in a grouped row;
 * Android Material 3 dialog pickers (design="material").
 * Values are wall-clock LocalDate/LocalTime in the plan's time zone.
 */
import React from 'react';
import { Platform, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { formatDateShort, formatTime12, LocalDate, LocalTime } from '@/domain/time';
import { Row, Txt } from '@/ui/components';
import { useAppTheme } from '@/ui/theme/ThemeProvider';
import { space } from '@/ui/theme/tokens';

const pad = (n: number) => String(n).padStart(2, '0');

function toPickerDate(date: LocalDate, time: LocalTime): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  return new Date(y, m - 1, d, h, mi);
}
const fromPickerDate = (v: Date): LocalDate => `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
const fromPickerTime = (v: Date): LocalTime => `${pad(v.getHours())}:${pad(v.getMinutes())}`;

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
  const value = toPickerDate(date, time);

  if (Platform.OS === 'ios') {
    const row = (label: string, mode: 'date' | 'time') => (
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg, minHeight: 52 }}>
        <Txt kind="body">{label}</Txt>
        <DateTimePicker
          value={value}
          mode={mode}
          display="compact"
          minuteInterval={1}
          accentColor={t.c.primary}
          themeVariant={t.dark ? 'dark' : 'light'}
          minimumDate={mode === 'date' ? minimumDate : undefined}
          onChange={(_e, v) => v && onChange(mode === 'date' ? { date: fromPickerDate(v), time } : { date, time: fromPickerTime(v) })}
        />
      </View>
    );
    return (
      <>
        {row('Date', 'date')}
        <View style={{ height: 0.5, backgroundColor: t.c.separator, marginLeft: space.lg }} />
        {row('Time', 'time')}
      </>
    );
  }

  const open = (mode: 'date' | 'time') =>
    DateTimePickerAndroid.open({
      value,
      mode,
      design: 'material',
      is24Hour: false,
      minimumDate: mode === 'date' ? minimumDate : undefined,
      onChange: (e, v) => {
        if (e.type !== 'set' || !v) return;
        onChange(mode === 'date' ? { date: fromPickerDate(v), time } : { date, time: fromPickerTime(v) });
      },
    });
  return (
    <>
      <Row title="Date" icon="calendar" value={formatDateShort(date)} onPress={() => open('date')} />
      <Row title="Time" icon="clock" value={formatTime12(time)} onPress={() => open('time')} last />
    </>
  );
}

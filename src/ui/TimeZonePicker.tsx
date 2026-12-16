/**
 * Pick any of the world's time zones: a search field (city, country, nearby city or GMT offset)
 * over one fast list. The phone's own zone is listed first. Used in onboarding and Settings.
 * iOS: inset grouped list with a checkmark (HIG). Android: Material 3 list items with a radio.
 */
import React, { useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';
import { RadioButton, Searchbar, TouchableRipple } from 'react-native-paper';
import { findZone, gmtOffsetLabel, searchTimeZones, type TimeZoneInfo } from '@/domain/timeZones';
import { Icon, Txt, webNoOutline } from './components';
import { IOS, MAX_FONT_SCALE } from './platform';
import { useAppTheme } from './theme/ThemeProvider';
import { radius, space } from './theme/tokens';

const ROW = IOS ? 60 : 72;

export function TimeZonePicker({
  value,
  deviceZone,
  onChange,
  style,
  bottomInset = 0,
}: {
  value: string;
  deviceZone: string;
  onChange: (zone: string) => void;
  style?: StyleProp<ViewStyle>;
  bottomInset?: number;
}) {
  const t = useAppTheme();
  const [query, setQuery] = useState('');
  const now = useRef(Date.now()).current;
  const offsets = useRef(new Map<string, string>()).current;
  const offsetOf = (id: string) => {
    let o = offsets.get(id);
    if (o === undefined) offsets.set(id, (o = gmtOffsetLabel(id, now)));
    return o;
  };

  const data = useMemo(() => {
    const hits = searchTimeZones(query, now);
    if (query.trim()) return hits;
    // No search: this phone's zone, then the one already chosen, then everything A–Z.
    const top = [deviceZone, value].filter((z, i, a) => a.indexOf(z) === i);
    const pinned = top.map((id) => findZone(id) ?? { id, city: id.replace(/_/g, ' '), country: '' });
    return [...pinned, ...hits.filter((z) => !top.includes(z.id))];
  }, [query, deviceZone, value, now]);

  const renderItem = ({ item, index }: { item: TimeZoneInfo; index: number }) => {
    const selected = item.id === value;
    const isPhone = item.id === deviceZone;
    const offset = offsetOf(item.id);
    const label = `${item.city}${item.country ? `, ${item.country}` : ''}, ${offset}${isPhone ? ', this phone' : ''}`;
    const body = (
      <View style={[styles.row, { height: ROW }]}>
        {!IOS ? (
          <View pointerEvents="none" style={{ marginRight: space.sm }}>
            <RadioButton value={item.id} status={selected ? 'checked' : 'unchecked'} color={t.c.primary} />
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <Txt kind="body" numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {item.city}
            {isPhone ? (
              <Txt kind="subhead" color={t.c.primary}>
                {'  ·  This phone'}
              </Txt>
            ) : null}
          </Txt>
          {item.country ? (
            <Txt kind="subhead" color={t.c.muted} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {item.country}
            </Txt>
          ) : null}
        </View>
        <Txt kind="subhead" color={t.c.muted} style={{ marginLeft: space.sm }} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {offset}
        </Txt>
        {IOS ? <View style={{ width: 28, alignItems: 'flex-end' }}>{selected ? <Icon name="check" size={17} color={t.c.primary} /> : null}</View> : null}
      </View>
    );
    const sep =
      IOS && index < data.length - 1 ? (
        <View
          style={{
            height: StyleSheet.hairlineWidth,
            backgroundColor: t.c.separator,
            marginLeft: space.lg,
          }}
        />
      ) : null;
    const a11y = {
      accessibilityRole: 'radio' as const,
      accessibilityState: { selected },
      accessibilityLabel: label,
    };
    return IOS ? (
      <View style={{ backgroundColor: t.c.cardBg }}>
        <Pressable
          {...a11y}
          onPress={() => onChange(item.id)}
          style={({ pressed }) => ({
            backgroundColor: pressed ? t.c.separator : 'transparent',
          })}
        >
          {body}
        </Pressable>
        {sep}
      </View>
    ) : (
      <TouchableRipple {...a11y} onPress={() => onChange(item.id)}>
        {body}
      </TouchableRipple>
    );
  };

  return (
    <View style={[{ flex: 1 }, style]}>
      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
        {IOS ? (
          <View style={[styles.iosSearch, { backgroundColor: t.dark ? t.c.surface : '#7676801F' }]}>
            <Icon name="search" size={16} color={t.c.muted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="City, country or GMT+5:30"
              placeholderTextColor={t.c.muted}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              clearButtonMode="while-editing"
              accessibilityLabel="Search time zones"
              style={{
                flex: 1,
                fontSize: 17,
                color: t.c.ink,
                paddingVertical: 8,
                marginLeft: 6,
              }}
            />
          </View>
        ) : (
          <Searchbar value={query} onChangeText={setQuery} placeholder="City, country or GMT+5:30" autoCorrect={false} autoCapitalize="none" accessibilityLabel="Search time zones" />
        )}
      </View>
      <FlatList
        data={data}
        keyExtractor={(z) => z.id}
        renderItem={renderItem}
        getItemLayout={(_, i) => ({
          length: ROW + (IOS ? StyleSheet.hairlineWidth : 0),
          offset: (ROW + (IOS ? StyleSheet.hairlineWidth : 0)) * i,
          index: i,
        })}
        initialNumToRender={14}
        windowSize={7}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        style={IOS ? { marginHorizontal: space.lg, borderRadius: 10 } : undefined}
        contentContainerStyle={{ paddingBottom: bottomInset }}
        ListEmptyComponent={
          <View style={{ padding: space.xl, alignItems: 'center' }}>
            <Txt kind="body" color={t.c.muted} style={{ textAlign: 'center' }}>
              No time zone matches “{query.trim()}”. Try a nearby big city or a GMT offset like +5:30.
            </Txt>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
  },
  iosSearch: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.sm + 2,
    paddingHorizontal: space.sm,
    minHeight: 36,
  },
});

/**
 * Platform components: one shared API, native behaviour per platform.
 * Android -> Material 3 (react-native-paper MD3): buttons, outlined fields, chips, list items.
 * iOS -> HIG: grouped inset lists, 44pt rows, filled/tinted buttons, SF Symbols.
 */
import React from 'react';
import { ActivityIndicator as RNSpinner, Platform, Pressable, ScrollView, StyleProp, StyleSheet, Text, TextInput, TextInputProps, TextStyle, View, ViewStyle } from 'react-native';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { ActivityIndicator, Button, Chip, FAB as PaperFab, HelperText, TextInput as PaperInput, TouchableRipple } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from './theme/ThemeProvider';
import { radius, space, type, TypeRole } from './theme/tokens';
import type { ReminderStatus } from '@/domain/models';
import { MaterialSymbol, MaterialSymbolFill, type MaterialSymbolName } from './symbols';
import { IOS, IS_WEB, MAX_CONTENT_WIDTH, MAX_FONT_SCALE } from './platform';

export { IOS };

/* ---------------- Icons ---------------- */
/** One name, the native symbol on each platform: SF Symbols on iOS (HIG), Material Symbols on Android (M3). */
const ICONS = {
  calendar: { ios: 'calendar', android: 'calendar_today' },
  clock: { ios: 'clock', android: 'schedule' },
  bell: { ios: 'bell', android: 'notifications' },
  bellOff: { ios: 'bell.slash', android: 'notifications_off' },
  check: { ios: 'checkmark', android: 'check' },
  close: { ios: 'xmark', android: 'close' },
  edit: { ios: 'pencil', android: 'edit' },
  trash: { ios: 'trash', android: 'delete' },
  settings: { ios: 'gearshape', android: 'settings' },
  chevron: { ios: 'chevron.right', android: 'chevron_right' },
  expand: { ios: 'chevron.down', android: 'expand_more' },
  sparkle: { ios: 'sparkles', android: 'auto_awesome' },
  alert: { ios: 'exclamationmark.triangle', android: 'warning' },
  person: { ios: 'person.crop.circle', android: 'account_circle' },
  globe: { ios: 'globe', android: 'public' },
  location: { ios: 'mappin.and.ellipse', android: 'location_on' },
  info: { ios: 'info.circle', android: 'info' },
  today: { ios: 'calendar', android: 'today' },
  upcoming: { ios: 'calendar.badge.clock', android: 'event_upcoming' },
  plus: { ios: 'plus', android: 'add' },
  mic: { ios: 'mic', android: 'mic' },
  send: { ios: 'arrow.up', android: 'arrow_upward' },
  pause: { ios: 'pause.fill', android: 'pause' },
  search: { ios: 'magnifyingglass', android: 'search' },
  back: { ios: 'chevron.left', android: 'arrow_back' },
} as const satisfies Record<string, { ios: string; android: MaterialSymbolName }>;
export type IconName = keyof typeof ICONS;

/** `filled` follows each platform's rule for selected tabs: SF `.fill` variant, Material Symbols FILL 1. */
export function Icon({ name, size = 20, color, filled }: { name: IconName; size?: number; color?: string; filled?: boolean }) {
  const t = useAppTheme();
  const tint = color ?? t.c.muted;
  const android = ICONS[name].android;
  if (Platform.OS === 'ios') {
    const sf = filled && name === 'settings' ? 'gearshape.fill' : ICONS[name].ios;
    return <SymbolView name={sf as SFSymbol} size={size} tintColor={tint} weight="regular" fallback={<MaterialSymbol name={android} size={size} color={tint} />} />;
  }
  const Set = filled ? MaterialSymbolFill : MaterialSymbol;
  return <Set name={android} size={size} color={tint} />;
}

/* ---------------- Text ---------------- */
export function Txt({
  kind = 'body',
  color,
  style,
  children,
  ...rest
}: {
  kind?: TypeRole;
  color?: string;
  style?: StyleProp<TextStyle>;
  children: React.ReactNode;
} & Omit<React.ComponentProps<typeof Text>, 'style' | 'children'>) {
  const t = useAppTheme();
  return (
    <Text {...rest} style={[type[kind], { color: color ?? t.c.ink }, style]}>
      {children}
    </Text>
  );
}

/* ---------------- Layout ---------------- */
export function Screen({ children, contentStyle }: { children: React.ReactNode; contentStyle?: StyleProp<ViewStyle> }) {
  const t = useAppTheme();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.c.screenBg }}
      contentContainerStyle={[{ paddingBottom: space.xxl * 2, paddingTop: IOS ? 0 : space.sm }, centered, contentStyle]}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
    >
      {children}
    </ScrollView>
  );
}

export function Section({ title, footer, children, style }: { title?: string; footer?: string; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useAppTheme();
  return (
    <View style={[{ marginTop: IOS ? 20 : space.xl, marginHorizontal: space.lg }, style]}>
      {title ? (
        <Txt
          kind={IOS ? 'footnote' : 'label'}
          color={IOS ? t.c.muted : t.c.primary}
          style={{
            marginBottom: IOS ? 6 : space.sm,
            marginLeft: IOS ? space.lg : 0,
          }}
        >
          {title}
        </Txt>
      ) : null}
      <View
        style={{
          backgroundColor: t.c.cardBg,
          borderRadius: IOS ? 10 : radius.md,
          overflow: 'hidden',
        }}
      >
        {children}
      </View>
      {footer ? (
        <Txt
          kind="footnote"
          color={t.c.muted}
          style={{
            marginTop: space.sm,
            marginHorizontal: IOS ? space.lg : space.xs,
          }}
        >
          {footer}
        </Txt>
      ) : null}
    </View>
  );
}

export function Row({
  title,
  subtitle,
  value,
  icon,
  onPress,
  destructive,
  last,
  right,
  accessibilityHint,
}: {
  title: string;
  subtitle?: string;
  value?: string;
  icon?: IconName;
  onPress?: () => void;
  destructive?: boolean;
  last?: boolean;
  right?: React.ReactNode;
  accessibilityHint?: string;
}) {
  const t = useAppTheme();
  const color = destructive ? t.c.danger : t.c.ink;
  const body = (
    <View
      style={[
        styles.row,
        {
          minHeight: IOS ? 44 : subtitle ? 72 : 56,
          paddingVertical: subtitle ? space.sm + 2 : space.sm,
        },
      ]}
    >
      {icon ? (
        <View style={{ marginRight: space.md }}>
          <Icon name={icon} color={destructive ? t.c.danger : t.c.primary} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <Txt kind="body" color={color} numberOfLines={2}>
          {title}
        </Txt>
        {subtitle ? (
          <Txt kind="subhead" color={t.c.muted} style={{ marginTop: 2 }}>
            {subtitle}
          </Txt>
        ) : null}
      </View>
      {value ? (
        <Txt kind="body" color={t.c.muted} style={{ marginLeft: space.sm }}>
          {value}
        </Txt>
      ) : null}
      {right}
      {onPress && IOS && !destructive ? <Icon name="chevron" size={13} color={`${t.c.muted}99`} /> : null}
    </View>
  );
  const sep = !last ? (
    <View
      style={{
        height: StyleSheet.hairlineWidth,
        backgroundColor: t.c.separator,
        marginLeft: icon ? 52 : space.lg,
      }}
    />
  ) : null;
  if (!onPress)
    return (
      <>
        {body}
        {sep}
      </>
    );
  if (IOS) {
    return (
      <>
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityHint={accessibilityHint}
          style={({ pressed }) => ({
            backgroundColor: pressed ? t.c.separator : 'transparent',
          })}
        >
          {body}
        </Pressable>
        {sep}
      </>
    );
  }
  return (
    <>
      <TouchableRipple onPress={onPress} accessibilityRole="button" accessibilityHint={accessibilityHint}>
        {body}
      </TouchableRipple>
      {sep}
    </>
  );
}

/* ---------------- Buttons ---------------- */
export type ButtonVariant = 'filled' | 'tonal' | 'text' | 'destructive';

export function AppButton({
  label,
  onPress,
  variant = 'filled',
  disabled,
  loading,
  style,
  accessibilityHint,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
}) {
  const t = useAppTheme();
  if (!IOS) {
    const mode = variant === 'filled' ? 'contained' : variant === 'tonal' ? 'contained-tonal' : 'text';
    return (
      <Button
        mode={mode}
        onPress={onPress}
        disabled={disabled || loading}
        loading={loading}
        textColor={variant === 'destructive' ? t.c.danger : undefined}
        style={[{ borderRadius: radius.lg }, style]}
        hitSlop={4}
        accessibilityHint={accessibilityHint}
      >
        {label}
      </Button>
    );
  }
  const bg = variant === 'filled' ? t.c.primary : variant === 'tonal' ? t.c.primaryContainer : 'transparent';
  const fg = variant === 'filled' ? t.c.onPrimary : variant === 'tonal' ? t.c.onPrimaryContainer : variant === 'destructive' ? t.c.danger : t.c.primary;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityState={{
        disabled: !!(disabled || loading),
        busy: !!loading,
      }}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [
        {
          minHeight: 50,
          borderRadius: radius.md,
          backgroundColor: bg,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: space.lg,
          opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <RNSpinner color={fg} />
      ) : (
        <Txt kind="headline" color={fg}>
          {label}
        </Txt>
      )}
    </Pressable>
  );
}

/* ---------------- Inputs ---------------- */
export function AppTextInput({ label, error, helper, style, ...props }: { label: string; error?: string | null; helper?: string } & Omit<TextInputProps, 'style'> & { style?: StyleProp<ViewStyle> }) {
  const t = useAppTheme();
  if (!IOS) {
    return (
      <View style={style}>
        <PaperInput mode="outlined" label={label} error={!!error} {...(props as object)} />
        {error || helper ? <HelperText type={error ? 'error' : 'info'}>{error ?? helper}</HelperText> : null}
      </View>
    );
  }
  return (
    <View style={style}>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={t.c.muted}
        {...props}
        style={{
          ...type.body,
          color: t.c.ink,
          backgroundColor: t.c.cardBg,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: error ? t.c.danger : t.c.separator,
          paddingHorizontal: space.md,
          paddingVertical: space.md,
          minHeight: props.multiline ? 96 : 48,
          textAlignVertical: props.multiline ? 'top' : 'center',
          ...webNoOutline,
        }}
      />
      {error || helper ? (
        <Txt kind="footnote" color={error ? t.c.danger : t.c.muted} style={{ marginTop: space.xs, marginLeft: space.xs }}>
          {error ?? helper}
        </Txt>
      ) : null}
    </View>
  );
}

export function ChoiceChip({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  const t = useAppTheme();
  if (!IOS) {
    return (
      <Chip mode="outlined" selected={selected} showSelectedCheck={!!selected} onPress={onPress} style={{ marginRight: space.sm, marginBottom: space.sm }} compact={false}>
        {label}
      </Chip>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      style={({ pressed }) => ({
        minHeight: 36,
        paddingHorizontal: space.lg,
        borderRadius: radius.pill,
        justifyContent: 'center',
        marginRight: space.sm,
        marginBottom: space.sm,
        backgroundColor: selected ? t.c.primary : t.c.primaryContainer,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Txt kind="subhead" color={selected ? t.c.onPrimary : t.c.onPrimaryContainer} style={{ fontWeight: '600' }}>
        {label}
      </Txt>
    </Pressable>
  );
}

/**
 * A choice in a question screen (onboarding): emoji + label. iOS: a rounded pill that outlines in
 * the brand colour when picked (the pattern Monzo and Revolut use). Android: a Material 3 filter chip.
 */
export function OptionChip({ label, emoji, selected, onPress }: { label: string; emoji?: string; selected?: boolean; onPress: () => void }) {
  const t = useAppTheme();
  const text = emoji ? `${emoji}  ${label}` : label;
  if (!IOS) {
    return (
      <Chip
        mode="outlined"
        selected={selected}
        showSelectedCheck={false}
        onPress={onPress}
        style={{
          marginRight: space.sm,
          marginBottom: space.sm,
          backgroundColor: selected ? t.c.primaryContainer : undefined,
        }}
        textStyle={{ color: selected ? t.c.onPrimaryContainer : t.c.ink }}
        accessibilityState={{ selected: !!selected }}
        maxFontSizeMultiplier={MAX_FONT_SCALE}
      >
        {text}
      </Chip>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      style={({ pressed }) => ({
        minHeight: 44,
        paddingHorizontal: 14,
        borderRadius: radius.pill,
        justifyContent: 'center',
        marginRight: space.sm,
        marginBottom: space.sm,
        borderWidth: 1.5,
        borderColor: selected ? t.c.primary : 'transparent',
        backgroundColor: selected ? t.c.primaryContainer : t.c.cardBg,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Txt kind="callout" color={selected ? t.c.onPrimaryContainer : t.c.ink} style={{ fontWeight: selected ? '600' : '400' }} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {text}
      </Txt>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{children}</View>;
}

/* ---------------- Feedback ---------------- */
export function Notice({ tone = 'info', title, body, actionLabel, onAction }: { tone?: 'info' | 'warning' | 'danger'; title: string; body?: string; actionLabel?: string; onAction?: () => void }) {
  const t = useAppTheme();
  const color = tone === 'danger' ? t.c.danger : tone === 'warning' ? t.c.warning : t.c.primary;
  return (
    <View
      style={{
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: t.c.separator,
        backgroundColor: t.c.cardBg,
        padding: space.lg,
        flexDirection: 'row',
        gap: space.md,
      }}
      accessibilityRole="alert"
    >
      <Icon name={tone === 'info' ? 'info' : 'alert'} color={color} />
      <View style={{ flex: 1 }}>
        <Txt kind="headline">{title}</Txt>
        {body ? (
          <Txt kind="subhead" color={t.c.muted} style={{ marginTop: 2 }}>
            {body}
          </Txt>
        ) : null}
        {actionLabel && onAction ? (
          <AppButton
            label={actionLabel}
            onPress={onAction}
            variant="text"
            style={{
              alignSelf: 'flex-start',
              marginTop: space.xs,
              marginLeft: IOS ? -space.lg : -space.md,
            }}
          />
        ) : null}
      </View>
    </View>
  );
}

export function Spinner() {
  const t = useAppTheme();
  return IOS ? <RNSpinner color={t.c.primary} /> : <ActivityIndicator color={t.c.primary} />;
}

const STATUS_COPY: Record<ReminderStatus, string> = {
  scheduled: 'Scheduled',
  pending: 'Alerts off',
  failed: "Couldn't schedule",
  skipped_past: 'Time passed',
};

export function StatusPill({ status }: { status: ReminderStatus }) {
  const t = useAppTheme();
  const ok = status === 'scheduled';
  return (
    <View
      style={{
        paddingHorizontal: space.sm,
        paddingVertical: 2,
        borderRadius: radius.pill,
        backgroundColor: ok ? t.c.primaryContainer : t.c.surface,
        borderWidth: ok ? 0 : 1,
        borderColor: t.c.separator,
      }}
    >
      <Txt kind="caption" color={ok ? t.c.onPrimaryContainer : status === 'failed' ? t.c.danger : t.c.muted}>
        {STATUS_COPY[status]}
      </Txt>
    </View>
  );
}

/* ---------------- Tab screens ---------------- */
/** A tab's scrolling page with its own large title (HIG large title / Material 3 headline). */
export function TabScreen({ title, subtitle, children, bottomInset = 96 }: { title: string; subtitle?: string; children: React.ReactNode; bottomInset?: number }) {
  const t = useAppTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.c.screenBg }}
      contentContainerStyle={[
        {
          paddingTop: insets.top + (IOS ? 44 : space.lg),
          paddingBottom: bottomInset,
        },
        centered,
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={{ marginHorizontal: space.lg }}>
        <Txt kind="largeTitle" accessibilityRole="header">
          {title}
        </Txt>
        {subtitle ? (
          <Txt kind="subhead" color={t.c.muted} style={{ marginTop: 2 }}>
            {subtitle}
          </Txt>
        ) : null}
      </View>
      {children}
    </ScrollView>
  );
}

/** The + button: Material 3 FAB on Android (56 dp, 16 dp from the edges); the same shape on iOS, as Todoist does. */
export function Fab({ onPress, label }: { onPress: () => void; label: string }) {
  const t = useAppTheme();
  if (!IOS) {
    return (
      <PaperFab
        icon={({ size, color }) => <MaterialSymbol name="add" size={size} color={color} />}
        onPress={onPress}
        accessibilityLabel={label}
        style={{ position: 'absolute', right: space.lg, bottom: space.lg }}
      />
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        position: 'absolute',
        right: space.lg,
        bottom: space.lg,
        width: 56,
        height: 56,
        borderRadius: 28,
        backgroundColor: t.c.primary,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.8 : 1,
        shadowColor: t.c.primary,
        shadowOpacity: 0.35,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
      })}
    >
      <Icon name="plus" size={24} color={t.c.onPrimary} />
    </Pressable>
  );
}

/** Browsers draw a focus ring on inputs; the app's own border already shows focus. */
export const webNoOutline: TextStyle = IS_WEB ? ({ outlineWidth: 0 } as TextStyle) : {};

/** Keeps phone-style columns readable on tablets and in desktop browsers. */
const centered: ViewStyle = {
  width: '100%',
  maxWidth: MAX_CONTENT_WIDTH,
  alignSelf: 'center',
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
  },
});

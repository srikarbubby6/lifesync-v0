/** F03: change the time zone, chosen from every zone in the world. Applies to new suggestions only. */
import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { deviceTimeZone } from '@/domain/time';
import { canonicalZone } from '@/domain/timeZones';
import { useApp } from '@/state/AppProvider';
import { Txt } from '@/ui/components';
import { TimeZonePicker } from '@/ui/TimeZonePicker';
import { MAX_CONTENT_WIDTH } from '@/ui/platform';
import { useAppTheme } from '@/ui/theme/ThemeProvider';
import { space } from '@/ui/theme/tokens';

export default function TimeZoneScreen() {
  const app = useApp();
  const t = useAppTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const p = app.profile!;
  return (
    <View style={{ flex: 1, backgroundColor: t.c.screenBg }}>
      <View
        style={{
          flex: 1,
          width: '100%',
          maxWidth: MAX_CONTENT_WIDTH,
          alignSelf: 'center',
          paddingTop: space.md,
        }}
      >
        <Txt kind="footnote" color={t.c.muted} style={{ marginHorizontal: space.xl, marginBottom: space.md }}>
          New suggestions use this zone. Plans you already confirmed keep their own time.
        </Txt>
        <TimeZonePicker
          value={p.timeZone}
          deviceZone={canonicalZone(deviceTimeZone())}
          bottomInset={insets.bottom + space.lg}
          onChange={async (timeZone) => {
            await app.updateProfile({ ...p, timeZone, updatedAt: Date.now() });
            router.back();
          }}
        />
      </View>
    </View>
  );
}

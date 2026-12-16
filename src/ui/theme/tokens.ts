/** Shared design tokens: spacing (4pt grid), radius, and platform type scales. */
import { TextStyle } from 'react-native';
import { IOS } from '../platform';

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 20, pill: 999 } as const;

type TypeRole = 'largeTitle' | 'title' | 'headline' | 'body' | 'callout' | 'subhead' | 'footnote' | 'caption' | 'label';

/** iOS: HIG Dynamic Type defaults (SF Pro via the system font). */
const ios: Record<TypeRole, TextStyle> = {
  largeTitle: { fontSize: 34, lineHeight: 41, fontWeight: '700' },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 17, lineHeight: 22, fontWeight: '400' },
  callout: { fontSize: 16, lineHeight: 21, fontWeight: '400' },
  subhead: { fontSize: 15, lineHeight: 20, fontWeight: '400' },
  footnote: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '400' },
  label: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
};

/** Android: Material 3 type scale (Roboto via the system font). */
const android: Record<TypeRole, TextStyle> = {
  largeTitle: { fontSize: 28, lineHeight: 36, fontWeight: '400' }, // headlineMedium
  title: { fontSize: 22, lineHeight: 28, fontWeight: '400' }, // titleLarge
  headline: { fontSize: 16, lineHeight: 24, fontWeight: '500' }, // titleMedium
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400' }, // bodyLarge
  callout: { fontSize: 15, lineHeight: 22, fontWeight: '400' },
  subhead: { fontSize: 14, lineHeight: 20, fontWeight: '400' }, // bodyMedium
  footnote: { fontSize: 12, lineHeight: 16, fontWeight: '400' }, // bodySmall
  caption: { fontSize: 11, lineHeight: 16, fontWeight: '500' }, // labelSmall
  label: { fontSize: 14, lineHeight: 20, fontWeight: '500' }, // labelLarge
};

export const type: Record<TypeRole, TextStyle> = IOS ? ios : android;
export type { TypeRole };

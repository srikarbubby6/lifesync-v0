/**
 * Android icons: Google's Material Symbols Outlined (weight 400, grade 0, 24 dp optical size),
 * cut down to the 25 glyphs LifeSync uses so they load instantly in Expo Go.
 * Built from the official variable font (Apache 2.0, see assets/fonts/MaterialSymbols-LICENSE.txt):
 * LifeSyncSymbols = FILL 0 (outline, for content); LifeSyncSymbolsFill = FILL 1 (the selected tab, as Material 3 asks).
 */
import createIconSet from '@expo/vector-icons/createIconSet';

export const MATERIAL_SYMBOLS = {
  account_circle: 59475,
  add: 57669,
  arrow_back: 58820,
  arrow_upward: 58840,
  auto_awesome: 58975,
  calendar_today: 59701,
  check: 58826,
  chevron_right: 58377,
  close: 57676,
  delete: 59506,
  edit: 57680,
  event_upcoming: 62008,
  expand_more: 58831,
  info: 59534,
  location_on: 57544,
  mic: 57385,
  notifications: 59380,
  notifications_off: 59382,
  pause: 57396,
  public: 59403,
  schedule: 57746,
  search: 59574,
  settings: 59576,
  today: 59615,
  warning: 57346,
} as const;
export type MaterialSymbolName = keyof typeof MATERIAL_SYMBOLS;

export const MaterialSymbol = createIconSet(MATERIAL_SYMBOLS, 'LifeSyncSymbols', require('../../assets/fonts/LifeSyncSymbols.ttf'));
export const MaterialSymbolFill = createIconSet(MATERIAL_SYMBOLS, 'LifeSyncSymbolsFill', require('../../assets/fonts/LifeSyncSymbolsFill.ttf'));

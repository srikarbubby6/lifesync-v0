/**
 * Brand palettes. Both share identical semantic keys, so switching is one constant.
 * The user chose B "Deep indigo" (Dec 2026); A "Calm teal-green" is kept as the alternative.
 */
export interface Palette {
  bg: string;
  surface: string;
  ink: string;
  muted: string;
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  outline: string;
  danger: string;
  warning: string;
}

export interface BrandPalette {
  name: string;
  light: Palette;
  dark: Palette;
}

export const PALETTE_A: BrandPalette = {
  name: 'Calm teal-green',
  light: {
    bg: '#FFFFFF',
    surface: '#F4F7F6',
    ink: '#101614',
    muted: '#5A6662',
    primary: '#0E7C66',
    onPrimary: '#FFFFFF',
    primaryContainer: '#CFF3E7',
    onPrimaryContainer: '#00382C',
    outline: '#DCE3E0',
    danger: '#B3261E',
    warning: '#8A5300',
  },
  dark: {
    bg: '#0D1211',
    surface: '#161D1B',
    ink: '#E9EFED',
    muted: '#9AA7A3',
    primary: '#5FD4B3',
    onPrimary: '#00382C',
    primaryContainer: '#0E4F42',
    onPrimaryContainer: '#CFF3E7',
    outline: '#2A3431',
    danger: '#F2B8B5',
    warning: '#FFC27A',
  },
};

export const PALETTE_B: BrandPalette = {
  name: 'Deep indigo',
  light: {
    bg: '#FFFFFF',
    surface: '#F5F6FA',
    ink: '#12131A',
    muted: '#5B5F70',
    primary: '#3F4AA8',
    onPrimary: '#FFFFFF',
    primaryContainer: '#E0E3FF',
    onPrimaryContainer: '#141C66',
    outline: '#DDE0EA',
    danger: '#B3261E',
    warning: '#8A5300',
  },
  dark: {
    bg: '#0E0F17',
    surface: '#171925',
    ink: '#E8E9F2',
    muted: '#9EA2B5',
    primary: '#B9C0FF',
    onPrimary: '#141C66',
    primaryContainer: '#2C3580',
    onPrimaryContainer: '#E0E3FF',
    outline: '#2B2E40',
    danger: '#F2B8B5',
    warning: '#FFC27A',
  },
};

/** The single switch. Set to PALETTE_A to try the teal-green alternative. */
export const ACTIVE_PALETTE: BrandPalette = PALETTE_B;

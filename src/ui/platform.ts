/**
 * Which design language to draw: HIG on iPhone, Material 3 on Android.
 * In the browser demo the visitor picks one (?look=ios or ?look=android); iOS is the default.
 */
import { Platform } from 'react-native';

export const IS_WEB = Platform.OS === 'web';

function webLook(): 'ios' | 'android' {
  try {
    const search: string = (globalThis as { location?: { search?: string } }).location?.search ?? '';
    return /[?&]look=android\b/.test(search) ? 'android' : 'ios';
  } catch {
    return 'ios';
  }
}

/** True when screens should follow Apple's HIG (iPhone, or the iOS look in the web demo). */
export const IOS = Platform.OS === 'ios' || (IS_WEB && webLook() === 'ios');

/** Widest a phone-style column grows on tablets and desktop browsers, so lines stay readable. */
export const MAX_CONTENT_WIDTH = 640;

/** Cap for the user's text-size setting in tight spots (chips, tab labels), so layouts don't break. */
export const MAX_FONT_SCALE = 1.6;

/**
 * Alert.alert with the same arguments everywhere. Phones show the native alert; the web demo
 * (where Alert.alert does nothing) uses the browser's confirm / alert dialogs instead.
 */
import { Alert, type AlertButton } from 'react-native';
import { IS_WEB } from './platform';

export function showAlert(title: string, message?: string, buttons?: AlertButton[]) {
  if (!IS_WEB) return Alert.alert(title, message, buttons);
  const text = message ? `${title}\n\n${message}` : title;
  const action = buttons?.find((b) => b.style !== 'cancel' && b.onPress);
  if (!action) {
    window.alert(text);
    buttons?.[0]?.onPress?.();
    return;
  }
  if (window.confirm(text)) action.onPress?.();
}

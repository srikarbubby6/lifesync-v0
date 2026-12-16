/** F01: verify the emailed one-time code, then the session is stored in secure storage. */
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AUTH_ERROR_COPY, isValidCode } from '@/auth/authService';
import { useApp } from '@/state/AppProvider';
import { MAX_CONTENT_WIDTH } from '@/ui/platform';
import { AppButton, AppTextInput, Txt } from '@/ui/components';
import { useAppTheme } from '@/ui/theme/ThemeProvider';
import { space } from '@/ui/theme/tokens';

const RESEND_SECONDS = 30;

export default function Verify() {
  const { email = '' } = useLocalSearchParams<{ email?: string }>();
  const { auth, completeSignIn } = useApp();
  const t = useAppTheme();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(RESEND_SECONDS);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  async function verify() {
    setError(null);
    if (!isValidCode(code)) return setError('Enter the code from the email.');
    setBusy(true);
    const res = await auth.verifyCode(email, code);
    if (!res.ok) {
      setBusy(false);
      return setError(AUTH_ERROR_COPY[res.error]);
    }
    await completeSignIn(res.session);
  }

  async function resend() {
    setError(null);
    const res = await auth.sendCode(email);
    if (!res.ok) return setError(AUTH_ERROR_COPY[res.error]);
    setWait(RESEND_SECONDS);
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: t.c.screenBg }}>
      <ScrollView contentContainerStyle={{ padding: space.xl, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
        <Txt kind="body" color={t.c.muted} style={{ marginBottom: space.xl }}>
          We sent a code to <Txt kind="body" style={{ fontWeight: '600' }}>{email}</Txt>. It expires after a few minutes.
        </Txt>
        <AppTextInput
          label="One-time code"
          placeholder="123456"
          value={code}
          onChangeText={(v) => {
            setCode(v.replace(/\D/g, '').slice(0, 10));
            setError(null);
          }}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          autoFocus
          maxLength={10}
          returnKeyType="done"
          onSubmitEditing={verify}
          error={error}
        />
        <AppButton label="Verify and continue" onPress={verify} loading={busy} style={{ marginTop: space.lg }} />
        <AppButton
          label={wait > 0 ? `Resend code in ${wait}s` : 'Resend code'}
          onPress={resend}
          variant="text"
          disabled={wait > 0}
          style={{ marginTop: space.sm }}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

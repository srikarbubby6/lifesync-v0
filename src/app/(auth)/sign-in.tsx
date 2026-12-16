/** F01: register or sign in with an email one-time code (no passwords stored). */
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AUTH_ERROR_COPY, isValidEmail, MOCK_CODE } from '@/auth/authService';
import { useApp } from '@/state/AppProvider';
import { MAX_CONTENT_WIDTH } from '@/ui/platform';
import { AppButton, AppTextInput, Notice, Txt } from '@/ui/components';
import { useAppTheme } from '@/ui/theme/ThemeProvider';
import { radius, space } from '@/ui/theme/tokens';

export default function SignIn() {
  const { auth, signOutReason } = useApp();
  const t = useAppTheme();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send() {
    setError(null);
    if (!isValidEmail(email)) return setError(AUTH_ERROR_COPY.invalid_email);
    setBusy(true);
    const res = await auth.sendCode(email);
    setBusy(false);
    if (!res.ok) return setError(AUTH_ERROR_COPY[res.error]);
    router.push({ pathname: '/verify', params: { email: email.trim().toLowerCase() } });
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.c.screenBg }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, padding: space.xl, justifyContent: 'center', width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' }}>
        <View style={{ width: 56, height: 56, borderRadius: radius.lg, backgroundColor: t.c.primary, alignItems: 'center', justifyContent: 'center', marginBottom: space.xl }} accessible={false}>
          <Txt kind="title" color={t.c.onPrimary}>L</Txt>
        </View>
        <Txt kind="largeTitle" accessibilityRole="header">LifeSync</Txt>
        <Txt kind="body" color={t.c.muted} style={{ marginTop: space.sm, marginBottom: space.xl }}>
          Turn plans from your messages into reminders, and nothing is saved until you approve it.
        </Txt>
        {signOutReason === 'expired' ? (
          <View style={{ marginBottom: space.lg }}>
            <Notice tone="warning" title="You were signed out" body="Your session expired. Sign in again to continue." />
          </View>
        ) : null}
        <AppTextInput
          label="Email"
          placeholder="you@example.com"
          value={email}
          onChangeText={(v) => {
            setEmail(v);
            setError(null);
          }}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="emailAddress"
          autoComplete="email"
          returnKeyType="send"
          onSubmitEditing={send}
          error={error}
        />
        <AppButton label="Send sign-in code" onPress={send} loading={busy} style={{ marginTop: space.lg }} />
        <Txt kind="footnote" color={t.c.muted} style={{ marginTop: space.lg, textAlign: 'center' }}>
          We'll email you a one-time code. New here? The same code creates your account.
        </Txt>
        {auth.kind === 'mock' ? (
          <Txt kind="footnote" color={t.c.muted} style={{ marginTop: space.sm, textAlign: 'center' }}>
            Demo mode: any email works, and the code is {MOCK_CODE}.
          </Txt>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

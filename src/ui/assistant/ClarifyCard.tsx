/** F08 Clarification: one targeted question at a time; the answer is merged and revalidated. */
import React, { useState } from 'react';
import { View } from 'react-native';
import type { Question } from '@/domain/proposal';
import { AppButton, AppTextInput, ChipRow, ChoiceChip, Txt } from '@/ui/components';
import { useAppTheme } from '@/ui/theme/ThemeProvider';
import { radius, space } from '@/ui/theme/tokens';

export function ClarifyCard({
  question,
  draftTitle,
  onAnswer,
  onDiscard,
}: {
  question: Question;
  draftTitle: string | null;
  onAnswer: (a: { value?: string; text?: string }) => void;
  onDiscard: () => void;
}) {
  const t = useAppTheme();
  const [text, setText] = useState('');
  return (
    <View style={{ marginHorizontal: space.lg, marginTop: space.lg }}>
      <View style={{ padding: space.lg, borderRadius: radius.lg, borderTopLeftRadius: radius.sm, backgroundColor: t.c.primaryContainer, alignSelf: 'flex-start', maxWidth: '95%' }}>
        {draftTitle ? (
          <Txt kind="footnote" color={t.c.onPrimaryContainer} style={{ opacity: 0.8, marginBottom: 2 }}>
            {draftTitle}
          </Txt>
        ) : null}
        <Txt kind="body" color={t.c.onPrimaryContainer} accessibilityLiveRegion="polite">
          {question.prompt}
        </Txt>
      </View>
      {question.error ? (
        <Txt kind="subhead" color={t.c.danger} style={{ marginTop: space.sm }}>
          {question.error}
        </Txt>
      ) : null}
      {question.choices.length ? (
        <View style={{ marginTop: space.md }}>
          <ChipRow>
            {question.choices.map((c) => (
              <ChoiceChip key={c.value} label={c.label} onPress={() => onAnswer({ value: c.value })} />
            ))}
          </ChipRow>
        </View>
      ) : null}
      {question.allowText ? (
        <View style={{ marginTop: space.sm, flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
          <AppTextInput
            label="Your answer"
            placeholder={question.placeholder}
            value={text}
            onChangeText={setText}
            style={{ flex: 1 }}
            returnKeyType="send"
            onSubmitEditing={() => text.trim() && onAnswer({ text })}
          />
          <AppButton label="Send" onPress={() => onAnswer({ text })} disabled={!text.trim()} variant="tonal" style={{ marginTop: 4 }} />
        </View>
      ) : null}
      <AppButton label="Discard" variant="text" onPress={onDiscard} style={{ alignSelf: 'flex-start', marginTop: space.xs }} />
    </View>
  );
}

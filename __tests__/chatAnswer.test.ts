import { typedAnswer } from '@/domain/chatAnswer';
import type { Question } from '@/domain/proposal';

const ampm: Question = { field: 'am_pm', prompt: '6:00 in the morning or evening?', choices: [{ label: '6:00 AM', value: '06:00' }, { label: '6:00 PM', value: '18:00' }], allowText: false };
const tentative: Question = { field: 'confirm_tentative', prompt: 'Is this plan confirmed?', choices: [{ label: 'Yes, add it', value: 'yes' }, { label: 'Not now', value: 'no' }], allowText: false };
const time: Question = { field: 'time', prompt: 'What time?', choices: [], allowText: true, placeholder: 'e.g. 6:30 PM' };

describe('typedAnswer (chat replies to an open question)', () => {
  it.each([
    ['6:00 PM', '18:00'],
    ['6 pm', '18:00'],
    ['morning', '06:00'],
    ['in the evening please', '18:00'],
  ])('AM/PM: %s', (text, value) => expect(typedAnswer(ampm, text)).toEqual({ value }));

  it('does not guess when AM/PM is unclear, so the message is read as a new plan', () => {
    expect(typedAnswer(ampm, 'Dinner with Priya on Friday')).toBeNull();
  });

  it.each([
    ['yes', 'yes'],
    ['Okay', 'yes'],
    ['not now', 'no'],
  ])('tentative plan: %s', (text, value) => expect(typedAnswer(tentative, text)).toEqual({ value }));

  it('passes free text through when the question takes text', () => {
    expect(typedAnswer(time, '6:43 pm')).toEqual({ text: '6:43 pm' });
  });
});

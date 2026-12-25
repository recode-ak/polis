import { describe, expect, it } from 'bun:test';
import { type ObjectRecord, RecordWords, reworded } from './record-words';

const day = (month: number) => Date.UTC(2027, month, 1);
const [T1, T2, T3, T4] = [day(1), day(2), day(3), day(4)] as const;
const sent = { kind: 'stageSubmitted', at: T1, by: 'вера' };
const fix = (no: number, at: number, said: object) => ({
  kind: 'wordsCorrected',
  no,
  at,
  by: 'вера',
  ...said,
});

/**
 * Две сдачи одними словами; у первой дважды исправлено `ready` и раз —
 * `where`, у второй `ready` исправлено между ними.
 */
const RECORDS: readonly ObjectRecord[] = [
  { ...sent, no: 1, stage: 1, ready: 'Текст', where: 'docs' },
  { ...sent, no: 2, stage: 2, ready: 'Текст', where: 'docs' },
  fix(3, T2, { record: 1, field: 'ready', text: 'Весь текст' }),
  fix(4, T2, { record: 2, field: 'ready', text: 'Макет' }),
  fix(5, T3, { record: 1, field: 'where', text: 'readme' }),
  fix(6, T4, { record: 1, field: 'ready', text: 'Текст' }),
];

describe('RecordWords', () => {
  const words = new RecordWords(RECORDS);

  it('исправлено дважды — действует последнее, прежние от старой к новой', () => {
    expect(words.find(1, 'ready')).toEqual({
      text: 'Текст',
      at: T4,
      previous: [
        { text: 'Текст', at: T1 },
        { text: 'Весь текст', at: T2 },
      ],
    });
  });

  it('чужие исправления не в счёт: ни другого поля, ни другой записи', () => {
    expect(words.find(1, 'where')).toEqual({
      text: 'readme',
      at: T3,
      previous: [{ text: 'docs', at: T1 }],
    });
    expect(words.find(2, 'ready')).toMatchObject({ text: 'Макет', at: T2 });
  });

  it('запись по номеру; нет такой — ничего', () => {
    expect(words.record(2)).toBe(RECORDS[1]);
    expect(words.record(7)).toBeUndefined();
  });

  it('не исправляли — прежних нет; ни записи, ни таких слов — ничего', () => {
    expect(words.find(2, 'where')).toStrictEqual({ text: 'docs', at: T1 });
    expect(words.find(1, 'reason')).toBeUndefined();
    expect(words.find(1, 'stage')).toBeUndefined();
    expect(words.find(7, 'ready')).toBeUndefined();
  });
});

it('reworded: новые слова, прежние — рядом, от старых к новым; исходные целы', () => {
  const first = { text: 'раз', at: T1 };
  const second = reworded(first, 'два', T2);
  const third = reworded(second, 'раз', T3);

  expect(third).toEqual({
    text: 'раз',
    at: T3,
    previous: [first, { text: 'два', at: T2 }],
  });
  expect(second.previous).toEqual([first]);
  expect(first).toEqual({ text: 'раз', at: T1 });
});

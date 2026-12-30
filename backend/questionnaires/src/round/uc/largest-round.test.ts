import { expect, it } from 'bun:test';
import type { ListPersonAnswersUcDef } from '@polis/domain/questionnaires';
import type { OutputOf } from 'dmg-core';
import { expectOk, testUuid } from 'dmg-core/testing';
import {
  as,
  GUEST,
  MENTOR,
  type OpenInput,
  openInput,
  QuestionnairesStand,
} from '../../questionnaires.fixture';

// Больше четырёх мегабайт одна сторона другой не передаст: предел тела —
// `MAX_BODY_BYTES` платформы, наружу он не отдан.
const MAX_BODY = 4 * 1024 * 1024;
const KB = 1024;
const sizeOf = (value: unknown) => Buffer.byteLength(JSON.stringify(value));

type Page = OutputOf<typeof ListPersonAnswersUcDef>;
type Question = OpenInput['sheets'][number]['parts'][number]['questions'];
/** По шесть ответов в 4000 знаков; с прежними, такими же, — сто килобайт. */
const asks: Question = Array.from({ length: 6 }, (_, at) => ({
  ...{ code: `q${at}`, text: 'Расскажи', kind: 'words' },
}));
/** Листы — до двухсот килобайт. */
const filler: Question = Array.from({ length: 460 }, (_, at) => ({
  ...{ code: `q${at}`, text: 'я'.repeat(200), kind: 'words' },
}));
const rows = Array.from({ length: 30 }, (_, at) => testUuid(`row-${at}`));
/** Каждый говорит о своём человеке: своих слов — тоже тридцать. */
const persons = rows.map((_, at) => testUuid(`person-${at}`));
const largest = {
  ...openInput,
  sheets: [
    {
      code: 'mentor',
      parts: [{ code: 'students', about: 'people', questions: asks }],
    },
    {
      code: 'more',
      parts: [{ code: 'week', about: 'occasion', questions: filler }],
    },
  ],
  asked: rows.map((askedId, at) => ({
    ...{ ...openInput.asked[0], askedId },
    people: {
      students: [
        { personId: persons[at], as: { code: 'student', label: 'студент' } },
      ],
    },
  })),
} as OpenInput;

it('предельный круг с прежними и своими словами — меньше четырёх мегабайт, сказанное — страницами по мегабайту', async () => {
  const stand = new QuestionnairesStand();
  expect(sizeOf(largest.sheets)).toBeGreaterThan(195 * KB);
  expectOk(await stand.open(largest));
  /** Все ответы одной строки: этой буквой, до предела. */
  const inputs = (at: number, letter: string) =>
    asks.map(({ code: question }) => ({
      ...{ askedId: rows[at] ?? '', part: 'students', question },
      ...{ personId: persons[at], said: { words: letter.repeat(4000) } },
    }));
  for (const [at, askedId] of rows.entries()) {
    for (const input of inputs(at, 'я')) {
      expectOk(await stand.save(input, as(MENTOR)));
    }
    expectOk(await stand.finish(askedId, as(MENTOR)));
  }
  for (const [at, askedId] of rows.entries()) {
    for (const input of inputs(at, 'ю')) {
      expectOk(await stand.revise(input, as(MENTOR)));
    }
    if (at % 2) expectOk(await stand.erase(askedId, as(MENTOR)));
  }
  for (const personId of persons) {
    for (const text of ['а'.repeat(4000), 'б'.repeat(4000), 'в'.repeat(2000)]) {
      expectOk(await stand.sayOwn(text, as(personId)));
    }
  }
  const whole = expectOk(await stand.round(GUEST));
  for (const { said, previous, erasedAt } of whole.answers ?? []) {
    expect(said).toHaveLength(erasedAt ? 0 : 6);
    expect(previous).toHaveLength(erasedAt ? 12 : 6);
    expect(sizeOf([said, previous])).toBeGreaterThan(95 * KB);
  }
  expect(sizeOf(whole.ownWords)).toBeGreaterThan(30 * 19 * KB);
  expect(sizeOf(whole)).toBeLessThan(MAX_BODY);

  const seen: string[] = [];
  const sizes: number[] = [];
  for (let offset: number | undefined = 0; offset !== undefined; ) {
    const input = { personIds: persons, limit: 50, offset };
    const page: Page = expectOk(await stand.about(input));
    const { items, total } = page;
    expect(total).toBe(30);
    seen.push(...items.map(({ askedId }) => askedId));
    sizes.push(sizeOf(items));
    offset = page.next;
  }
  expect(seen).toEqual(rows);
  expect(sizes.length).toBeGreaterThan(2);
  // Скобки и запятые страницы — не строки: их мегабайт не считает.
  expect(Math.max(...sizes)).toBeLessThan(KB * KB + 100);
}, 60_000);

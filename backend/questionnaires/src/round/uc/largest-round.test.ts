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
  STUDENT,
} from '../../questionnaires.fixture';

// Больше четырёх мегабайт одна сторона другой не передаст: предел тела —
// `MAX_BODY_BYTES` платформы, наружу он не отдан.
const MAX_BODY = 4 * 1024 * 1024;
const KB = 1024;
const sizeOf = (value: unknown) => Buffer.byteLength(JSON.stringify(value));

type Page = OutputOf<typeof ListPersonAnswersUcDef>;
type Question = OpenInput['sheets'][number]['parts'][number]['questions'];
/** По двенадцать ответов в 4000 знаков и один короче — сто килобайт. */
const lengths = [...Array.from({ length: 12 }, () => 4000), 2000];
const asks: Question = lengths.map((_, at) => ({
  ...{ code: `q${at}`, text: 'Расскажи', kind: 'words' },
}));
/** Листы — до двухсот килобайт. */
const filler: Question = Array.from({ length: 460 }, (_, at) => ({
  ...{ code: `q${at}`, text: 'я'.repeat(200), kind: 'words' },
}));
const rows = Array.from({ length: 30 }, (_, at) => testUuid(`row-${at}`));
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
  asked: rows.map((askedId) => ({ ...openInput.asked[0], askedId })),
} as OpenInput;

it('предельный круг — меньше четырёх мегабайт, сказанное — страницами по мегабайту', async () => {
  const stand = new QuestionnairesStand();
  expect(sizeOf(largest.sheets)).toBeGreaterThan(195 * KB);
  expectOk(await stand.open(largest));
  for (const askedId of rows) {
    for (const [at, length] of lengths.entries()) {
      const place = { part: 'students', personId: STUDENT, question: `q${at}` };
      const said = { words: 'я'.repeat(length) };
      expectOk(await stand.save({ askedId, ...place, said }, as(MENTOR)));
    }
    expectOk(await stand.finish(askedId, as(MENTOR)));
  }
  const whole = expectOk(await stand.round(GUEST));
  const said = whole.answers?.map((each) => each.said) ?? [];
  expect(said.map(({ length }) => length)).toEqual(rows.map(() => 13));
  expect(sizeOf(said[0])).toBeGreaterThan(98 * KB);
  expect(sizeOf(whole)).toBeLessThan(MAX_BODY);

  const seen: string[] = [];
  const sizes: number[] = [];
  for (let offset: number | undefined = 0; offset !== undefined; ) {
    const input = { personIds: [STUDENT], limit: 50, offset };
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

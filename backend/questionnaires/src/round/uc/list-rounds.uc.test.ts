import { beforeEach, describe, expect, it } from 'bun:test';
import type { ListRoundsUcDef } from '@polis/domain/questionnaires';
import type { OutputOf } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import {
  ALIEN,
  as,
  BY_MENTOR,
  BY_STUDENT,
  GUEST,
  MENTOR,
  marks,
  mentorSays,
  openInput,
  POLIS,
  QuestionnairesStand,
  ROUND,
  SCHOOL,
  SECOND,
  STUDENT,
  T0,
  T1,
  T2,
  thanksInput,
} from '../../questionnaires.fixture';

type Page = OutputOf<typeof ListRoundsUcDef>;
let stand: QuestionnairesStand;
beforeEach(() => {
  stand = new QuestionnairesStand();
});
const row = {
  ...{ roundId: ROUND, app: SCHOOL, polisId: POLIS, openedAt: T0 },
  ...{ occasion: openInput.occasion, refs: { group: 'g1' } },
};
type Input = Parameters<QuestionnairesStand['rounds']>[0];
const listed = async (input: Input = {}) =>
  expectOk(await stand.rounds(input)) as unknown;

describe('ListRoundsUc', () => {
  it('открыт: счёт и свои строки, о ком — не видно; закрыт — о каждом', async () => {
    expectOk(await stand.open());
    stand.ctx.setNow(T1);
    expectOk(await stand.save(mentorSays, as(MENTOR)));
    expect(await listed()).toEqual({
      ...{ items: [{ ...row, asked: 2, answered: 0 }], total: 1 },
    });
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    const mine = [{ askedId: BY_MENTOR, finishedAt: T1 }];
    expect(await listed({ askedPersonId: MENTOR })).toEqual({
      ...{ items: [{ ...row, asked: 2, answered: 1, mine }], total: 1 },
    });

    stand.ctx.setNow(T2);
    expectOk(await stand.finish(BY_STUDENT, as(STUDENT)));
    const ended = {
      ...{ ...row, asked: 2, answered: 1, closed: { by: 'all', at: T2 } },
      about: [{ personId: STUDENT, asked: 1, answered: 1 }],
    };
    for (const caller of [GUEST, as(ALIEN)]) {
      const res = await stand.rounds({ askedPersonId: STUDENT }, caller);
      expect(expectOk(res) as unknown).toEqual({
        items: [{ ...ended, mine: [{ askedId: BY_STUDENT, finishedAt: T2 }] }],
        total: 1,
      });
    }
  });

  it('срок вышел: о каждом с нулём; отмеченных не закончившим не выдаёт', async () => {
    const expiresAt = T2;
    expectOk(await stand.open({ ...thanksInput, expiresAt }));
    expectOk(await stand.mark(marks(ALIEN, STUDENT), as(MENTOR)));
    stand.ctx.setNow(T2);
    const nobody = { asked: 1, answered: 0 };
    expect(await listed({ aboutIds: [SECOND] })).toMatchObject({
      items: [
        {
          closed: { by: 'expired', at: T2 },
          about: [
            { personId: STUDENT, ...nobody },
            { personId: SECOND, ...nobody },
          ],
        },
      ],
    });
    expect(await listed({ aboutIds: [ALIEN] })).toEqual({
      ...{ items: [], total: 0 },
    });
  });

  it('обход по next — всё по одному разу, новые сверху', async () => {
    const names = Array.from({ length: 23 }, (_, at) => `r${at}`);
    for (const [at, name] of names.entries()) {
      stand.ctx.setNow(T0 + at);
      const asked = openInput.asked.map((each) => ({
        ...{ ...each, askedId: testUuid(`${name}-${each.askedId}`) },
      }));
      const input = { ...openInput, roundId: testUuid(name), asked };
      expectOk(await stand.open(input));
    }
    const expected = names.map((name) => testUuid(name)).reverse();
    for (const [limit, pages] of [
      ...([
        [undefined, 2],
        [10, 3],
        [23, 1],
      ] as const),
    ]) {
      const seen: string[] = [];
      let offset: number | undefined = 0;
      let count = 0;
      while (offset !== undefined) {
        const res = await stand.rounds({ offset, ...(limit && { limit }) });
        const page: Page = expectOk(res);
        expect(page.total).toBe(23);
        seen.push(...page.items.map(({ roundId }) => roundId));
        offset = page.next;
        count += 1;
      }
      expect(seen).toEqual(expected);
      expect(count).toBe(pages);
    }
    expect(await listed({ offset: 40 })).toEqual({ items: [], total: 23 });
  });

  it('негодная страница и длинный список — INPUT_VALIDATION', async () => {
    const polisIds = Array.from({ length: 101 }, (_, at) => testUuid(at));
    expectOk(await stand.rounds({ polisIds: polisIds.slice(1) }));
    for (const input of [{ limit: 51 }, { offset: -1 }, { polisIds }]) {
      expectErr(await stand.rounds(input), 'INPUT_VALIDATION');
    }
  });
});

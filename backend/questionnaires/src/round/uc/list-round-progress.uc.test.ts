import { beforeEach, describe, expect, it } from 'bun:test';
import { GuestCaller } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import {
  as,
  BY_MENTOR,
  BY_STUDENT,
  behind,
  MENTOR,
  mentorSays,
  type OpenInput,
  openInput,
  POLIS,
  QuestionnairesStand,
  ROUND,
  SCHOOL,
  STUDENT,
  studentSays,
  T0,
  T1,
  T2,
} from '../../questionnaires.fixture';

let stand: QuestionnairesStand;
beforeEach(async () => {
  stand = new QuestionnairesStand();
  expectOk(await stand.open());
  stand.ctx.setNow(T1);
});

const items = async (app?: string) =>
  expectOk(await stand.progress(app)).items as unknown;
const ids = async () =>
  expectOk(await stand.progress()).items.map(({ roundId }) => roundId);

/** Ещё один круг: свои id у круга и у строк. */
const another = (name: string, more: Partial<OpenInput> = {}): OpenInput => ({
  ...{ ...openInput, roundId: testUuid(name) },
  asked: openInput.asked.map((each) => ({
    ...{ ...each, askedId: testUuid(`${name}-${each.askedId}`) },
  })),
  ...more,
});

describe('ListRoundProgressUc', () => {
  it('кто не начал, начал и закончил, и сколько осталось; самих слов нет', async () => {
    const { occasion, refs } = openInput;
    const mentor = { askedId: BY_MENTOR, personId: MENTOR };
    const student = { askedId: BY_STUDENT, personId: STUDENT };
    const row = {
      ...{ roundId: ROUND, polisId: POLIS, occasion, refs, openedAt: T0 },
    };
    expect(await items()).toEqual([
      {
        ...row,
        asked: [
          { ...mentor, state: 'new', left: 2 },
          { ...student, state: 'new', left: 1 },
        ],
      },
    ]);
    expectOk(await stand.save(mentorSays, as(MENTOR)));
    expectOk(await stand.save(studentSays, as(STUDENT)));
    stand.ctx.setNow(T2);
    expectOk(await stand.finish(BY_STUDENT, as(STUDENT)));
    expect(await items()).toEqual([
      {
        ...row,
        asked: [
          { ...mentor, state: 'started', lastSavedAt: T1, left: 1 },
          { ...student, state: 'finished', lastSavedAt: T1, left: 0 },
        ],
      },
    ]);
    expect(JSON.stringify(await items())).not.toContain('Трудная');
  });

  it('только открытые, от ранних: закрытых и с вышедшим сроком нет', async () => {
    const [later, ending] = [another('later'), another('ending')];
    expectOk(await stand.open({ ...ending, expiresAt: T2 }));
    expectOk(await stand.open(later));
    expect(await ids()).toEqual([ROUND, ending.roundId, later.roundId]);
    expectOk(await stand.close());
    expect(await ids()).toEqual([ending.roundId, later.roundId]);
    // Срок вышел, а прогона ещё не было.
    stand.ctx.setNow(T2);
    expect(await ids()).toEqual([later.roundId]);
  });

  it('чужое приложение видит только свои; без подписи — ACCESS_DENIED', async () => {
    expect(await items('u7-dev')).toEqual([]);
    expectErr(await stand.progress(null), 'ACCESS_DENIED');
  });

  it('человек за вызовом не мешает; сам он и гость не спрашивают', async () => {
    expectOk(await stand.progress(SCHOOL, behind(MENTOR)));
    for (const caller of [as(MENTOR), new GuestCaller()]) {
      expect((await stand.progress(SCHOOL, caller)).ok).toBe(false);
    }
  });
});

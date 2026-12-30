import { beforeEach, describe, expect, it } from 'bun:test';
import { GuestCaller } from 'dmg-core';
import { expectErr, expectOk } from 'dmg-core/testing';
import {
  ALIEN,
  as,
  BY_MENTOR,
  BY_STUDENT,
  MENTOR,
  marks,
  mentorSays,
  openInput,
  POLIS,
  QuestionnairesStand,
  ROUND,
  SCHOOL,
  STUDENT,
  studentSays,
  T0,
  T1,
  thanks,
  thanksInput,
} from '../../questionnaires.fixture';

const GUEST = new GuestCaller();
let stand: QuestionnairesStand;
beforeEach(async () => {
  stand = new QuestionnairesStand();
  expectOk(await stand.open());
  stand.ctx.setNow(T1);
});

const always = {
  ...{ roundId: ROUND, app: SCHOOL, polisId: POLIS, openedAt: T0 },
  ...{ occasion: openInput.occasion, refs: { group: 'g1' } },
  sheets: openInput.sheets,
};
const mentorRow = {
  ...{ askedId: BY_MENTOR, personId: MENTOR, sheet: 'mentor' },
  people: openInput.asked[0]?.people,
};
const { askedId: _, ...mentorSaid } = mentorSays;

describe('GetRoundUc', () => {
  it('открыт: только счёт — ни слов, ни кого спросили, ни кто закончил', async () => {
    expectOk(await stand.save(mentorSays, as(MENTOR)));
    // Черновик — ещё не ответ.
    const draft = expectOk(await stand.round(GUEST));
    expect(draft).toEqual({ ...always, asked: 2, answered: 0 } as never);
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    for (const caller of [GUEST, as(STUDENT), as(MENTOR)]) {
      expect(expectOk(await stand.round(caller))).toEqual({
        ...{ ...always, asked: 2, answered: 1 },
      } as never);
    }
  });

  it('закрыт: каждый спрошенный и его слова — всем одинаково', async () => {
    expectOk(await stand.save(mentorSays, as(MENTOR)));
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    expectOk(await stand.finish(BY_STUDENT, as(STUDENT)));
    for (const caller of [GUEST, as(MENTOR)]) {
      expect(expectOk(await stand.round(caller))).toEqual({
        ...{ ...always, asked: 2, answered: 1 },
        closed: { by: 'all', at: T1 },
        answers: [
          { ...mentorRow, finishedAt: T1, answered: true, said: [mentorSaid] },
          {
            ...{ askedId: BY_STUDENT, personId: STUDENT, sheet: 'student' },
            ...{ finishedAt: T1, answered: false, said: [] },
          },
        ],
        ownWords: [],
      } as never);
    }
  });

  it('закрыт: видно сказанное об отмеченных, и добавленных тоже; пропусков нет', async () => {
    stand = new QuestionnairesStand();
    expectOk(await stand.open(thanksInput));
    expectOk(await stand.mark(marks(ALIEN, STUDENT), as(MENTOR)));
    const week = { askedId: BY_MENTOR, part: 'week' };
    const late = {
      ...{ ...week, question: 'late' },
      said: { options: ['yes'], clarify: { yes: 'Дважды' } },
    };
    const skipped = { skipped: true } as const;
    for (const each of [
      thanks(STUDENT, 'За чай'),
      thanks(ALIEN, 'За ключи'),
      { ...week, question: 'case', said: skipped },
      late,
    ]) {
      expectOk(await stand.save(each, as(MENTOR)));
    }
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    expectOk(await stand.finish(BY_STUDENT, as(STUDENT)));
    const { answers } = expectOk(await stand.round(GUEST));
    expect(answers?.[0]?.said).toEqual(
      [thanks(ALIEN, 'За ключи'), thanks(STUDENT, 'За чай'), late].map(
        ({ askedId: _, ...said }) => said,
      ) as never,
    );
    expect(JSON.stringify(answers)).not.toContain('skipped');
  });

  it('закрыт без него: черновик не раскрыт', async () => {
    expectOk(await stand.save(studentSays, as(STUDENT)));
    const round = await stand.roundRepo.findById(ROUND);
    if (!round) throw new Error('круга нет');
    // Досрочно и по сроку круг закрывают с фазы 3: пока — прямо в базе.
    const state = { ...round.snapshot(), closed: { by: 'expired', at: T1 } };
    await stand.store.commit(
      [
        (db) =>
          db.query('UPDATE round SET state = ?').run(JSON.stringify(state)),
      ],
      [],
    );
    const seen = expectOk(await stand.round(GUEST));
    expect(seen.answers?.[1]).toEqual({
      ...{ askedId: BY_STUDENT, personId: STUDENT, sheet: 'student' },
      ...{ answered: false, said: [] },
    });
    expect(JSON.stringify(seen)).not.toContain('Трудная');
  });

  it('круга нет — ROUND_NOT_FOUND', async () => {
    const res = await stand.round(GUEST, POLIS);
    expect(expectErr(res, 'ROUND_NOT_FOUND').payload).toEqual({
      roundId: POLIS,
    });
  });
});

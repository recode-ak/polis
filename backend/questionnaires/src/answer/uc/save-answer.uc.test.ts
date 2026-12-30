import { beforeEach, describe, expect, it } from 'bun:test';
import { GuestCaller } from 'dmg-core';
import { expectErr, expectOk } from 'dmg-core/testing';
import {
  ALIEN,
  ALONE,
  as,
  BY_MENTOR,
  BY_STUDENT,
  behind,
  MENTOR,
  marks,
  mentorSays,
  openInput,
  QuestionnairesStand,
  ROUND,
  SCHOOL,
  STUDENT,
  studentSays,
  T0,
  T1,
  T2,
  thanks,
  thanksInput,
} from '../../questionnaires.fixture';

let stand: QuestionnairesStand;
beforeEach(async () => {
  stand = new QuestionnairesStand();
  expectOk(await stand.open());
  stand.ctx.setNow(T1);
});

const week = { part: 'week', question: 'case' };
const steps = { part: 'students', personId: STUDENT, question: 'steps' };

describe('SaveAnswerUc', () => {
  it('сохраняет и отвечает ходом; круг не меняется', async () => {
    const round = await stand.roundRepo.findById(ROUND);
    const res = await stand.save(mentorSays, as(MENTOR));
    expect(expectOk(res)).toEqual({
      ...{ state: 'started', lastSavedAt: T1, picked: {}, left: 1 },
      steps: [
        { ...steps, state: 'answered', said: { options: ['always'] } },
        { ...week, state: 'empty' },
      ],
    });
    const answer = await stand.answerRepo.findById(BY_MENTOR);
    expect(answer?.said).toEqual([{ ...steps, said: { options: ['always'] } }]);
    const after = await stand.roundRepo.findById(ROUND);
    expect(after?.version).toBe(round?.version as number);
  });

  it('тот же ответ ещё раз — записи нет; снял — шаг снова пуст', async () => {
    expectOk(await stand.save(mentorSays, behind(MENTOR)));
    stand.ctx.setNow(T2);
    const again = expectOk(await stand.save(mentorSays, as(MENTOR)));
    expect(again).toMatchObject({ state: 'started', lastSavedAt: T1 });
    const none = { ...mentorSays, said: null };
    expect(expectOk(await stand.save(none, as(MENTOR)))).toMatchObject({
      ...{ state: 'started', lastSavedAt: T2, left: 2 },
    });
    expect(await stand.answerRepo.checkRecords()).toBe(1);
  });

  it('снять, ничего не сказав, — ответа не заводит', async () => {
    const res = await stand.save({ ...studentSays, said: null }, as(STUDENT));
    expect(expectOk(res)).toMatchObject({ state: 'new', left: 1 });
    expect(res.ok && res.value).not.toHaveProperty('lastSavedAt');
    expect(await stand.answerRepo.checkRecords()).toBe(0);
  });

  it('чужая строка и незнакомая — ANSWER_NOT_ASKED', async () => {
    const lost = { ...mentorSays, askedId: ROUND };
    expectErr(await stand.save(lost, as(MENTOR)), 'ANSWER_NOT_ASKED');
    expectErr(await stand.save(mentorSays, as(STUDENT)), 'ANSWER_NOT_ASKED');
    expectErr(await stand.save(mentorSays, as(ALIEN)), 'ANSWER_NOT_ASKED');
    expect(await stand.answerRepo.checkRecords()).toBe(0);
  });

  it('не из приложения круга, без человека, гость — нельзя', async () => {
    for (const app of ['u7-dev', 'cli', null]) {
      const res = await stand.save(mentorSays, as(MENTOR), app);
      expectErr(res, 'ACCESS_DENIED');
    }
    expectErr(await stand.save(mentorSays, ALONE), 'ACCESS_DENIED');
    expectErr(await stand.save(mentorSays, new GuestCaller()), 'UNAUTHORIZED');
    expect(await stand.answerRepo.checkRecords()).toBe(0);
  });

  it('после «Готово» — ANSWER_FINISHED, после конца круга — ROUND_CLOSED', async () => {
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    expectErr(await stand.save(mentorSays, as(MENTOR)), 'ANSWER_FINISHED');
    expectOk(await stand.finish(BY_STUDENT, as(STUDENT)));
    const res = await stand.save(mentorSays, as(MENTOR));
    expect(expectErr(res, 'ROUND_CLOSED').payload).toEqual({
      ...{ by: 'all', closedAt: T1 },
    });
  });

  it('не к месту — отказ, прежнее цело', async () => {
    expectOk(await stand.save(mentorSays, as(MENTOR)));
    const said = (more: object) =>
      stand.save({ ...mentorSays, ...more } as never, as(MENTOR));
    expectErr(await said({ question: 'x' }), 'ANSWER_OFF_PATH');
    const alien = await said({ said: { options: ['x'] } });
    expectErr(alien, 'ANSWER_NO_SUCH_OPTION');
    expectErr(await said({ said: { words: 'Да' } }), 'ANSWER_DOES_NOT_FIT');
    for (const later of [
      { skipped: false },
      { options: ['always'], clarify: { always: ' ' } },
      { options: ['always', 'always'] },
      { words: 'я'.repeat(4001) },
      { words: ' ' },
    ]) {
      expectErr(await said({ said: later }), 'INPUT_VALIDATION');
    }
    const unasked = { options: ['always'], clarify: { always: 'да' } };
    expectErr(await said({ said: unasked }), 'ANSWER_DOES_NOT_FIT');
    const answer = await stand.answerRepo.findById(BY_MENTOR);
    expect(answer?.said).toHaveLength(1);
  });

  it('пропуск сохраняется и виден автору; обязательный — ANSWER_REQUIRED', async () => {
    const skipped = { skipped: true } as const;
    const res = await stand.save({ ...mentorSays, said: skipped }, as(MENTOR));
    expect(expectOk(res)).toMatchObject({
      ...{ left: 1, steps: [{ state: 'skipped', said: skipped }, {}] },
    });
    stand = new QuestionnairesStand();
    expectOk(await stand.open(thanksInput));
    expectOk(await stand.mark(marks(STUDENT), as(MENTOR)));
    const must = { ...thanks(STUDENT, ''), said: skipped };
    expectErr(await stand.save(must, as(MENTOR)), 'ANSWER_REQUIRED');
  });
});

describe('GetMyAnswerUc', () => {
  it('весь экран ответа — и до первого слова, и после конца круга', async () => {
    const [mentor] = openInput.sheets;
    const fresh = expectOk(await stand.mine(BY_MENTOR, as(MENTOR)));
    expect(fresh).toEqual({
      askedId: BY_MENTOR,
      round: {
        ...{ roundId: ROUND, app: SCHOOL, polisId: openInput.polisId },
        ...{ occasion: openInput.occasion, refs: { group: 'g1' } },
        openedAt: T0,
      },
      sheet: mentor,
      people: openInput.asked[0]?.people,
      answer: {
        ...{ state: 'new', picked: {}, left: 2 },
        steps: [
          { ...steps, state: 'empty' },
          { ...week, state: 'empty' },
        ],
      },
    } as never);

    expectOk(await stand.save(mentorSays, as(MENTOR)));
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    expectOk(await stand.finish(BY_STUDENT, as(STUDENT)));
    const done = expectOk(await stand.mine(BY_MENTOR, behind(MENTOR)));
    expect(done.round.closed).toEqual({ by: 'all', at: T1 });
    expect(done.answer).toMatchObject({
      ...{ state: 'finished', finishedAt: T1, lastSavedAt: T1, left: 1 },
    });
    expect(done.answer.steps[0]?.said).toEqual({ options: ['always'] });
  });

  it('только автору: прочим — ANSWER_NOT_ASKED, приложению одному — ACCESS_DENIED', async () => {
    expectErr(await stand.mine(BY_MENTOR, as(STUDENT)), 'ANSWER_NOT_ASKED');
    expectErr(await stand.mine(ROUND, as(MENTOR)), 'ANSWER_NOT_ASKED');
    expectErr(await stand.mine(BY_MENTOR, ALONE), 'ACCESS_DENIED');
    const guest = new GuestCaller();
    expectErr(await stand.mine(BY_MENTOR, guest), 'UNAUTHORIZED');
  });
});

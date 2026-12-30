import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import {
  ALONE,
  as,
  BY_MENTOR,
  BY_STUDENT,
  behind,
  GUEST,
  MENTOR,
  mentorSays,
  POLIS,
  QuestionnairesStand,
  ROUND,
  STUDENT,
  studentSays,
  T1,
  T2,
} from '../../questionnaires.fixture';

let stand: QuestionnairesStand;
beforeEach(async () => {
  stand = new QuestionnairesStand();
  expectOk(await stand.open());
  expectOk(await stand.save(mentorSays, as(MENTOR)));
  expectOk(await stand.save(studentSays, as(STUDENT)));
  expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
  stand.ctx.setNow(T1);
});
/** Последнее «Готово» кончает круг. */
const closed = async () => {
  expectOk(await stand.finish(BY_STUDENT, as(STUDENT)));
};

const touched = {
  ...{ roundId: ROUND, polisId: POLIS },
  ...{ about: [STUDENT], authorIds: [MENTOR] },
};
/** Свои слова в круге и у каждой записи о студенте. */
const seen = async () => {
  const { ownWords } = expectOk(await stand.round(GUEST));
  const page = expectOk(await stand.about({ personIds: [STUDENT] }));
  return { ownWords, listed: page.items.map(({ ownWord }) => ownWord) };
};

describe('SayOwnWordUc', () => {
  it('видно в круге и в каждой записи; новое сменяет, прежнее с днём', async () => {
    await closed();
    expect(await seen()).toEqual({
      ...{ ownWords: [], listed: [undefined, undefined] },
    });
    // Полис закрыт или пропал — не мешает.
    stand.polisClosed = true;
    stand.polisLost = true;
    const first = await stand.sayOwn('Приходил', behind(STUDENT));
    expect(expectOk(first)).toEqual({ ...touched, changed: true });
    stand.ctx.setNow(T2);
    const again = await stand.sayOwn('Приходил', as(STUDENT));
    expect(expectOk(again)).toEqual({ ...touched, changed: false });
    expectOk(await stand.sayOwn('Приходил всегда', as(STUDENT)));
    const word = {
      ...{ text: 'Приходил всегда', at: T2 },
      previous: [{ text: 'Приходил', at: T1, until: T2 }],
    };
    expect(await seen()).toEqual({
      ownWords: [{ personId: STUDENT, ...word }],
      listed: [word, word],
    });
  });

  it('круг идёт — ROUND_STILL_OPEN; о нём никто — ROUND_NOTHING_ABOUT_YOU', async () => {
    const early = await stand.sayOwn('Нет', as(STUDENT));
    expectErr(early, 'ROUND_STILL_OPEN');
    await closed();
    const nobody = await stand.sayOwn('Нет', as(MENTOR));
    expectErr(nobody, 'ROUND_NOTHING_ABOUT_YOU');
  });

  it('чужой ответ потом стёрли — слово сказать можно', async () => {
    await closed();
    expectOk(await stand.erase(BY_MENTOR, as(MENTOR)));
    expect(expectOk(await stand.sayOwn('Нет', as(STUDENT)))).toEqual({
      ...{ ...touched, changed: true },
    });
  });

  it('больше 20 КБ со всеми прежними — ANSWER_TOO_LONG', async () => {
    await closed();
    for (const letter of 'аб') {
      expectOk(await stand.sayOwn(letter.repeat(4000), as(STUDENT)));
    }
    const last = await stand.sayOwn('в'.repeat(4000), as(STUDENT));
    expectErr(last, 'ANSWER_TOO_LONG');
    const long = await stand.sayOwn('в'.repeat(4001), as(STUDENT));
    expectErr(long, 'INPUT_VALIDATION');
  });
});

describe('EraseOwnWordUc', () => {
  it('стёр — день и прежнее; повтор безвреден, сказать заново можно', async () => {
    await closed();
    expectOk(await stand.sayOwn('Приходил', as(STUDENT)));
    stand.ctx.setNow(T2);
    for (const _ of [1, 2]) {
      const res = await stand.eraseOwn(as(STUDENT));
      expect(expectOk(res)).toEqual(touched);
      stand.ctx.setNow(T2 + 1);
    }
    const gone = { at: T1, until: T2, erased: true as const };
    const previous = [{ text: 'Приходил', ...gone }];
    const word = { at: T1, erasedAt: T2, previous };
    expect(await seen()).toEqual({
      ownWords: [{ personId: STUDENT, ...word }],
      listed: [word, word],
    });
    expectOk(await stand.sayOwn('Приходил', as(STUDENT)));
    const { ownWords } = await seen();
    expect(ownWords).toEqual([
      { personId: STUDENT, text: 'Приходил', at: T2 + 1, previous },
    ]);
  });

  it('не говорил — ROUND_NO_OWN_WORD', async () => {
    await closed();
    expectErr(await stand.eraseOwn(as(STUDENT)), 'ROUND_NO_OWN_WORD');
  });
});

describe('своё слово: кому нельзя', () => {
  it('круга нет, чужое приложение, без человека, гость', async () => {
    await closed();
    expectOk(await stand.sayOwn('Приходил', as(STUDENT)));
    const both = async (
      caller: Parameters<QuestionnairesStand['eraseOwn']>[0],
      code: 'ROUND_NOT_FOUND' | 'ACCESS_DENIED' | 'UNAUTHORIZED',
      app: string | null = 'open-school',
      roundId = ROUND,
    ) => {
      expectErr(await stand.sayOwn('Нет', caller, app, roundId), code);
      expectErr(await stand.eraseOwn(caller, app, roundId), code);
    };
    await both(as(STUDENT), 'ROUND_NOT_FOUND', 'open-school', POLIS);
    await both(as(STUDENT), 'ACCESS_DENIED', 'u7-dev');
    await both(as(STUDENT), 'ACCESS_DENIED', null);
    await both(ALONE, 'ACCESS_DENIED');
    await both(GUEST, 'UNAUTHORIZED');
    expect((await seen()).ownWords).toHaveLength(1);
  });
});

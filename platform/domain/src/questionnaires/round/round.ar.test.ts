import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { NOTHING, type Told } from '../answer/answer.state';
import type { OpenRound, RoundAr } from './round.ar';
import {
  BY_MENTOR,
  BY_STUDENT,
  byMentor,
  byStudent,
  MENTOR,
  openedRound,
  POLIS,
  ROUND,
  roundInput,
  SCHOOL,
  SECOND,
  STUDENT,
  T0,
  T1,
  T2,
} from './round.fixture';

const no = NOTHING;
/** Сказал о неделе; `personIds` — и об этих студентах. */
const told = (...personIds: string[]): Told => ({
  ...NOTHING,
  said: [
    ...personIds.map((personId) => ({
      ...{ part: 'students', personId, question: 'case' },
      said: { words: 'Держит' },
    })),
    { part: 'week', question: 'case', said: { words: 'Ровно' } },
  ],
});
const yes = told();
const statesOf = (round: RoundAr) =>
  round.asked.map(({ taskState }) => taskState);
const closingsOf = (round: RoundAr) =>
  round.tasksToClose().map(({ asked, outcome }) => [asked.askedId, outcome]);
const idsOf = (asked: readonly { readonly askedId: string }[]) =>
  asked.map(({ askedId }) => askedId);

const noticesOf = (round: RoundAr) =>
  round.pullEvents().map(({ name, payload }) => ({ name, payload }) as object);
const NOTICE = {
  name: 'questionnaires.round.closed',
  payload: { app: SCHOOL, roundId: ROUND, polisId: POLIS },
};

describe('RoundAr.create', () => {
  it('хранит договор как назван; задачи ещё не открыты, никто не закончил', () => {
    const round = openedRound();
    expect(round.details(T0)).toEqual({
      ...{ roundId: ROUND, app: SCHOOL, polisId: POLIS, openedAt: T0 },
      ...{ occasion: roundInput.occasion, refs: { group: 'g1' } },
      ...{ expiresAt: undefined, closed: undefined },
    });
    expect(round.sheets).toEqual(roundInput.sheets as never);
    expect(round.asked).toEqual([
      { ...byMentor, taskState: 'waiting' },
      { ...byStudent, taskState: 'waiting' },
    ] as never);
    expect(round.count()).toEqual({ asked: 2, answered: 0 });
    expect(round.pullEvents()).toEqual([]);
  });

  it('повтор — по приложению, полису, виду и ключу повода; подпись повода не в счёт', () => {
    const round = openedRound();
    const same = { app: SCHOOL, polisId: POLIS, occasion: roundInput.occasion };
    const { occasion } = same;
    expect(round.isSame(same)).toBe(true);
    const relabelled = { ...occasion, label: 'Иначе' };
    expect(round.isSame({ ...same, occasion: relabelled })).toBe(true);
    for (const other of [
      { app: 'u7' },
      { polisId: testUuid('other') },
      { occasion: { ...occasion, kind: 'course' } },
      { occasion: { ...occasion, key: 'w2' } },
    ]) {
      expect(round.isSame({ ...same, ...other })).toBe(false);
    }
  });
});

describe('RoundAr.finish', () => {
  it('последнее «Готово» кончает круг и шлёт одну весть; повтор — ничего', () => {
    const round = openedRound();
    expectOk(round.finish(BY_MENTOR, yes, T1));
    expect(round.ended(T1)).toBeUndefined();
    expect(round.pullEvents()).toEqual([]);

    expectOk(round.finish(BY_STUDENT, no, T2));
    expect(round.ended(T2)).toEqual({ by: 'all', at: T2 });
    expect(noticesOf(round)).toEqual([NOTICE]);

    const { version } = round;
    expectOk(round.finish(BY_MENTOR, no, T2));
    expect(round.version).toBe(version);
    expect(round.pullEvents()).toEqual([]);
    const silent = byMentor.people?.students?.map((each) => ({
      ...{ ...each, answered: false, told: false },
    }));
    expect(round.askedAt(BY_MENTOR)?.asked.finished).toEqual({
      ...{ at: T1, answered: true, people: silent as never, self: false },
    });
  });

  it('счёт — по авторам: две строки одного — один, «со слов» — другой', () => {
    const own = { ...byMentor, askedId: testUuid('own') };
    const asked = [
      byMentor,
      own,
      { ...own, askedId: testUuid('w1'), wordsOf: { name: 'Гульнара' } },
      { ...own, askedId: testUuid('w2'), wordsOf: { name: 'Гульнара' } },
      {
        ...own,
        askedId: testUuid('w3'),
        wordsOf: { name: 'Марат', personId: MENTOR },
      },
    ] as OpenRound['asked'];
    const round = openedRound({ asked });
    expect(round.count()).toEqual({ asked: 3, answered: 0 });
    expectOk(round.finish(BY_MENTOR, no, T1));
    expect(round.count().answered).toBe(0);
    expectOk(round.finish(own.askedId, yes, T1));
    expectOk(round.finish(testUuid('w3'), yes, T1));
    expectOk(round.finish(testUuid('w1'), yes, T1));
    expect(round.count()).toEqual({ asked: 3, answered: 2 });
  });
});

describe('RoundAr: о ком', () => {
  const as = { code: 'student', label: 'студент' };
  const spoke = { answered: true, told: true };
  const [own, gulnara, alien] = ['own', 'gulnara', 'alien'].map((name) =>
    testUuid(name),
  ) as [string, string, string];
  const rows = [
    byMentor,
    { ...byMentor, askedId: own },
    { ...byMentor, askedId: gulnara, wordsOf: { name: 'Гульнара' } },
    byStudent,
  ] as OpenRound['asked'];
  const aboutSelf: Told = {
    ...NOTHING,
    said: [{ part: 'me', question: 'steps', said: { options: ['always'] } }],
  };

  it('счёт о человеке — по авторам; молчал или не закончил — спросили', () => {
    const round = openedRound({ asked: rows });
    const count = (personId: string, asked: number, answered: number) => ({
      ...{ personId, asked, answered },
    });
    expect(round.countAbout()).toEqual([
      count(STUDENT, 2, 0),
      count(SECOND, 2, 0),
    ]);
    expectOk(round.finish(BY_MENTOR, told(STUDENT), T1));
    expectOk(round.finish(own, told(STUDENT, SECOND), T1));
    expectOk(round.finish(gulnara, told(SECOND), T1));
    // Сказанное о себе в счёт о нём не входит.
    expectOk(round.finish(BY_STUDENT, aboutSelf, T1));
    expect(round.countAbout()).toEqual([
      count(STUDENT, 2, 1),
      count(SECOND, 2, 2),
    ]);
  });

  it('упомянутые — построчно; о себе — без метки и только сказавший', () => {
    const round = openedRound();
    const silent = [STUDENT, SECOND].map((personId) => ({
      ...{ askedId: BY_MENTOR, personId, as, answered: false, told: false },
    }));
    expect(round.mentions).toEqual(silent);
    expectOk(round.finish(BY_MENTOR, told(SECOND), T1));
    expectOk(round.finish(BY_STUDENT, aboutSelf, T1));
    expect(round.mentions).toEqual([
      silent[0] as (typeof silent)[0],
      { askedId: BY_MENTOR, personId: SECOND, as, ...spoke },
      { askedId: BY_STUDENT, personId: STUDENT, ...spoke },
    ]);
  });

  it('сказанное об этих людях: метку называет каждый свою', () => {
    const friend = { code: 'friend', label: 'друг' };
    const students = byMentor.people?.students?.map((each) => ({
      ...{ ...each, as: friend },
    }));
    const people = { students };
    const asked = [byMentor, { ...byMentor, askedId: own, people }, byStudent];
    const round = openedRound({ asked } as Partial<OpenRound>);
    expectOk(round.finish(BY_MENTOR, told(STUDENT), T1));
    expectOk(round.finish(own, told(STUDENT), T1));
    expectOk(round.finish(BY_STUDENT, aboutSelf, T1));
    const saidBy = (personIds: string[], asCodes?: string[]) =>
      round.saidAbout({ personIds, asCodes }).map(({ askedId }) => askedId);
    expect(saidBy([STUDENT])).toEqual([BY_MENTOR, own, BY_STUDENT]);
    expect(saidBy([STUDENT], ['friend'])).toEqual([own]);
    expect(saidBy([STUDENT], ['student', 'friend'])).toEqual([BY_MENTOR, own]);
    // Спросили и промолчал — не сказанное.
    expect(saidBy([SECOND])).toEqual([]);
  });

  it('о себе со слов — о том, чьи слова; без id упомянуть некого', () => {
    const wordsOf = { name: 'Гульнара', personId: alien };
    const asked = [
      { ...byStudent, wordsOf },
      { ...byStudent, askedId: gulnara, wordsOf: { name: 'Гульнара' } },
    ] as OpenRound['asked'];
    const round = openedRound({ asked });
    expectOk(round.finish(BY_STUDENT, aboutSelf, T1));
    expectOk(round.finish(gulnara, aboutSelf, T1));
    expect(round.mentions).toEqual([
      { askedId: BY_STUDENT, personId: alien, ...spoke },
    ]);
  });

  it('сказал о себе и в списке, и в своей части — упомянут один раз', () => {
    const [mentor] = roundInput.sheets;
    const me = roundInput.sheets[1]?.parts ?? [];
    const sheets = [
      { code: 'mentor', parts: [...(mentor?.parts ?? []), ...me] },
    ];
    const asked = [{ ...byMentor, personId: STUDENT }] as OpenRound['asked'];
    const mentions = (told: Told) => {
      const round = openedRound({ sheets, asked } as Partial<OpenRound>);
      expectOk(round.finish(BY_MENTOR, told, T1));
      return round.mentions.filter(({ personId }) => personId === STUDENT);
    };
    const { said } = aboutSelf;
    const row = { askedId: BY_MENTOR, personId: STUDENT };
    expect(
      mentions({ ...NOTHING, said: [...told(STUDENT).said, ...said] }),
    ).toEqual([{ ...row, as, ...spoke }]);
    // В списке промолчал: метки у записи о себе нет.
    expect(mentions(aboutSelf)).toEqual([
      { ...row, as, answered: false, told: false },
      { ...row, ...spoke },
    ]);
  });
});

describe('RoundAr: конец', () => {
  const dueAt = T1;
  const due = () => openedRound({ expiresAt: dueAt });
  const expired = { by: 'expired', at: dueAt } as const;

  it('срок кончает круг с первой своей миллисекунды, записан конец или нет', () => {
    const round = due();
    expect(round.ended(dueAt - 1)).toBeUndefined();
    expectOk(round.ensureOpen(dueAt - 1));
    expect(round.details(dueAt - 1).closed).toBeUndefined();
    for (const at of [dueAt, T2]) {
      expect(round.ended(at)).toEqual(expired);
      expect(round.details(at).closed).toEqual(expired);
      const res = expectErr(round.ensureOpen(at), 'ROUND_CLOSED');
      expect(res.payload).toEqual({ by: 'expired', closedAt: dueAt });
    }
    expect(openedRound().ended(T2)).toBeUndefined();
  });

  it('последнее «Готово» мигом раньше срока — all, и срок уже ничего не меняет', () => {
    const round = due();
    expectOk(round.finish(BY_STUDENT, yes, dueAt - 1));
    expectOk(round.finish(BY_MENTOR, yes, dueAt - 1));
    expectOk(round.expire(dueAt));
    expect(round.ended(T2)).toEqual({ by: 'all', at: dueAt - 1 });
    expect(noticesOf(round)).toEqual([NOTICE]);
  });

  it.each([
    ['сначала «Готово»', false],
    ['сначала срок', true],
  ])(
    'последнее «Готово» в самый миг срока, %s — один исход и одна весть',
    (_name, isExpiredFirst) => {
      const round = due();
      expectOk(round.finish(BY_STUDENT, yes, T0));
      if (isExpiredFirst) expectOk(round.expire(dueAt));
      const late = round.finish(BY_MENTOR, yes, dueAt);
      expect(expectErr(late, 'ROUND_CLOSED').payload).toEqual({
        ...{ by: 'expired', closedAt: dueAt },
      });
      expectOk(round.expire(dueAt));
      expect(round.snapshot().closed).toEqual(expired);
      expect(noticesOf(round)).toEqual([NOTICE]);
      expect(round.askedAt(BY_MENTOR)?.asked.finished).toBeUndefined();
    },
  );

  it('срок не вышел или его нет — записывать нечего', () => {
    for (const round of [due(), openedRound()]) {
      const { version } = round;
      expectOk(round.expire(dueAt - 1));
      expect(round.version).toBe(version);
      expect(noticesOf(round)).toEqual([]);
    }
  });

  it('записан поздно, а кончился в срок; ещё раз — ничего', () => {
    const round = due();
    expectOk(round.expire(T2));
    expect(round.snapshot().closed).toEqual(expired);
    const { version } = round;
    expectOk(round.expire(T2));
    expect(round.version).toBe(version);
    expect(noticesOf(round)).toEqual([NOTICE]);
  });

  it('закрыло приложение — с причиной и вестью; второй раз — прежний конец', () => {
    const round = due();
    const first = round.close('Вернулся', T0);
    expect(expectOk(first)).toEqual({ closed: true });
    const ended = { by: 'app', at: T0, reason: 'Вернулся' } as const;
    expect(round.ended(T2)).toEqual(ended);
    expect(expectOk(round.close('Иначе', T2))).toEqual({ closed: false });
    expectOk(round.expire(T2));
    expect(round.ended(T2)).toEqual(ended);
    expect(noticesOf(round)).toEqual([NOTICE]);
  });

  it('приложение опоздало к сроку — closed: false, конец остаётся за сроком', () => {
    const round = due();
    expect(expectOk(round.close('Поздно', dueAt))).toEqual({ closed: false });
    expect(noticesOf(round)).toEqual([]);
    expect(round.ended(dueAt)).toEqual(expired);
  });
});

describe('RoundAr: задачи', () => {
  it('открыть — кому не открыта и не закончил; закрыть — кто закончил', () => {
    const round = openedRound();
    expect(idsOf(round.tasksToOpen(T1))).toEqual([BY_MENTOR, BY_STUDENT]);
    expect(round.tasksToClose()).toEqual([]);

    expectOk(round.markTasks([BY_MENTOR], 'open', T1));
    expect(statesOf(round)).toEqual(['open', 'waiting']);
    expect(idsOf(round.tasksToOpen(T1))).toEqual([BY_STUDENT]);

    // Закончил раньше, чем круг узнал о задаче: её могли и открыть.
    expectOk(round.finish(BY_STUDENT, yes, T1));
    expect(round.tasksToOpen(T1)).toEqual([]);
    expect(closingsOf(round)).toEqual([[BY_STUDENT, 'done']]);

    expectOk(round.markTasks([BY_STUDENT], 'closed', T2));
    expect(statesOf(round)).toEqual(['open', 'closed']);
    expect(round.tasksToClose()).toEqual([]);
  });

  it('срок вышел — задач не открывают; закрывают их, когда конец записан', () => {
    const round = openedRound({ expiresAt: T1 });
    expect(round.tasksToOpen(T1 - 1)).toHaveLength(2);
    expect(round.tasksToOpen(T1)).toEqual([]);
    expect(round.tasksToClose()).toEqual([]);
    expectOk(round.finish(BY_MENTOR, no, T0));
    expectOk(round.expire(T1));
    expect(closingsOf(round)).toEqual([
      [BY_MENTOR, 'done'],
      [BY_STUDENT, 'expired'],
    ]);
  });

  it('закрыло приложение — не закончившим cancelled; некого отметить — версия прежняя', () => {
    const round = openedRound();
    expectOk(round.finish(BY_STUDENT, no, T1));
    expectOk(round.close('Вернулся', T1));
    expect(round.tasksToOpen(T1)).toEqual([]);
    expect(closingsOf(round)).toEqual([
      [BY_MENTOR, 'cancelled'],
      [BY_STUDENT, 'done'],
    ]);
    const { version } = round;
    expectOk(round.markTasks([], 'open', T2));
    expect(round.version).toBe(version);
  });

  it('отстали — пока хоть одну не открыли или не закрыли', () => {
    const round = openedRound();
    expect(round.isLagging).toBe(true);
    expectOk(round.markTasks([BY_MENTOR, BY_STUDENT], 'open', T1));
    expect(round.isLagging).toBe(false);
    expectOk(round.finish(BY_STUDENT, no, T1));
    expect(round.isLagging).toBe(true);
    expectOk(round.markTasks([BY_STUDENT], 'closed', T1));
    expect(round.isLagging).toBe(false);
    expectOk(round.close('Вернулся', T1));
    expect(round.isLagging).toBe(true);
    expectOk(round.markTasks([BY_MENTOR], 'closed', T1));
    expect(round.isLagging).toBe(false);
  });

  it('спрошенный — вместе со своим листом; чужого id нет', () => {
    const round = openedRound();
    const found = round.askedAt(BY_STUDENT);
    expect(found?.asked.personId).toBe(STUDENT);
    expect(found?.sheet.code).toBe('student');
    expect(round.askedAt(ROUND)).toBeUndefined();
  });
});

const selfSaid: Told = {
  ...NOTHING,
  said: [{ part: 'me', question: 'steps', said: { options: ['always'] } }],
};
const markOf = (code: string) => ({ code, label: 'студент' });

describe('RoundAr: правка ответа', () => {
  const both = { personIds: [STUDENT, SECOND] };

  it('сказал правкой — запись есть, а счёт прежний', () => {
    const round = openedRound();
    expectOk(round.finish(BY_MENTOR, no, T1));
    expectOk(round.finish(BY_STUDENT, no, T1));
    const counts = () => [round.count(), round.countAbout()];
    const before = counts();
    expect(round.saidAbout(both)).toEqual([]);
    expectOk(round.reviseAbout(BY_MENTOR, told(STUDENT), T2));
    expectOk(round.reviseAbout(BY_STUDENT, selfSaid, T2));
    expect(
      round.saidAbout(both).map(({ askedId, personId }) => [askedId, personId]),
    ).toEqual([
      [BY_MENTOR, STUDENT],
      [BY_STUDENT, STUDENT],
    ]);
    expect(counts()).toEqual(before);
    expect(round.askedAt(BY_MENTOR)?.asked.finished).toMatchObject({
      ...{ at: T1, answered: false },
    });
  });

  it('снял до конца — записи нет, а «ответил» остаётся', () => {
    const round = openedRound();
    expectOk(round.finish(BY_MENTOR, told(STUDENT), T1));
    expectOk(round.reviseAbout(BY_MENTOR, yes, T2));
    expect(round.saidAbout(both)).toEqual([]);
    expect(round.countAbout()[0]).toMatchObject({ asked: 1, answered: 1 });
  });

  it('о ком не изменилось или «Готово» не нажато — писать нечего', () => {
    const round = openedRound();
    expectOk(round.finish(BY_MENTOR, told(STUDENT), T1));
    const { version } = round;
    expectOk(round.reviseAbout(BY_MENTOR, told(STUDENT), T2));
    expectOk(round.reviseAbout(BY_STUDENT, selfSaid, T2));
    expect(round.version).toBe(version);
  });

  it('метка — той части, где теперь сказано', () => {
    const [part] = roundInput.sheets[0]?.parts ?? [];
    if (!part) throw new Error('части нет');
    const sheets = [
      { code: 'mentor', parts: [part, { ...part, code: 'second' }] },
    ];
    const people = Object.fromEntries(
      ['students', 'second'].map((code) => [
        code,
        [{ personId: STUDENT, as: markOf(code) }],
      ]),
    );
    const asked = [{ ...byMentor, people }];
    const round = openedRound({ sheets, asked } as Partial<OpenRound>);
    expectOk(round.finish(BY_MENTOR, no, T1));
    const [said] = told(STUDENT).said;
    if (!said) throw new Error('ответа нет');
    const inSecond = { ...NOTHING, said: [{ ...said, part: 'second' }] };
    expectOk(round.reviseAbout(BY_MENTOR, inSecond, T2));
    expect(round.saidAbout(both).map(({ as }) => as?.code)).toEqual(['second']);
  });

  it('сказал в списке о другом, а в своей части о себе — оба; две строки — автор один', () => {
    const [part, about] = [roundInput.sheets[0], roundInput.sheets[1]];
    const parts = [...(part?.parts ?? []), ...(about?.parts ?? [])];
    const sheets = [{ code: 'mentor', parts }];
    const again = { ...byMentor, askedId: BY_STUDENT };
    const asked = [byMentor, again];
    const round = openedRound({ sheets, asked } as Partial<OpenRound>);
    const all = { ...NOTHING, said: [...told(STUDENT).said, ...selfSaid.said] };
    expectOk(round.finish(BY_MENTOR, all, T1));
    expectOk(round.finish(BY_STUDENT, told(STUDENT), T1));
    expect(round.whoseAnswer(BY_MENTOR).about).toEqual([STUDENT, MENTOR]);
    expect(round.whoseWord(STUDENT).authorIds).toEqual([MENTOR]);
  });

  it('о ком ответ и чей: со сказанным, и о себе; автор — чьи слова', () => {
    const round = openedRound();
    expect(round.whoseAnswer(BY_MENTOR)).toEqual({
      ...{ roundId: ROUND, polisId: POLIS, about: [], authorIds: [MENTOR] },
    });
    expectOk(round.finish(BY_MENTOR, told(SECOND), T1));
    expectOk(round.finish(BY_STUDENT, selfSaid, T1));
    expect(round.whoseAnswer(BY_MENTOR).about).toEqual([SECOND]);
    expect(round.whoseAnswer(BY_STUDENT)).toMatchObject({
      ...{ about: [STUDENT], authorIds: [STUDENT] },
    });
    const by = (wordsOf: object) =>
      openedRound({ asked: [{ ...byMentor, wordsOf }] as never }).whoseAnswer(
        BY_MENTOR,
      ).authorIds;
    expect(by({ name: 'Гульнара' })).toEqual([]);
    expect(by({ name: 'Гульнара', personId: SECOND })).toEqual([SECOND]);
  });
});

describe('RoundAr: своё слово', () => {
  /** Ментор сказал о студенте, студент — о себе; о втором — ничего. */
  const closed = () => {
    const round = openedRound();
    expectOk(round.finish(BY_MENTOR, told(STUDENT), T1));
    expectOk(round.finish(BY_STUDENT, selfSaid, T1));
    return round;
  };
  const say = (round: RoundAr, text: string, at = T2, personId = STUDENT) =>
    round.sayOwnWord({ personId, text }, at);

  it('одно на человека: повтор — ничего, новое — прежнее с днём', () => {
    const round = closed();
    expect(round.ownWords).toEqual([]);
    expect(expectOk(say(round, 'Приходил'))).toEqual({ changed: true });
    const { version } = round;
    expect(expectOk(say(round, 'Приходил', T2 + 1))).toEqual({
      changed: false,
    });
    expect(round.version).toBe(version);
    const first = { personId: STUDENT, text: 'Приходил', at: T2 };
    expect(round.ownWords).toEqual([first]);
    expectOk(say(round, 'Приходил всегда', T2 + 2));
    expect(round.ownWords).toEqual([
      {
        ...{ personId: STUDENT, text: 'Приходил всегда', at: T2 + 2 },
        previous: [{ text: 'Приходил', at: T2, until: T2 + 2 }],
      },
    ]);
  });

  it('пока круг идёт — ROUND_STILL_OPEN; срок вышел — уже можно', () => {
    const round = openedRound({ expiresAt: T2 });
    expectOk(round.finish(BY_MENTOR, told(STUDENT), T1));
    expectErr(say(round, 'Нет', T2 - 1), 'ROUND_STILL_OPEN');
    expectOk(say(round, 'Нет', T2));
  });

  it('о ком не сказали или сказал только он сам — ROUND_NOTHING_ABOUT_YOU', () => {
    const code = 'ROUND_NOTHING_ABOUT_YOU';
    const round = closed();
    expectErr(say(round, 'Нет', T2, SECOND), code);
    expectErr(say(round, 'Нет', T2, MENTOR), code);
    const alone = openedRound();
    expectOk(alone.finish(BY_MENTOR, no, T1));
    expectOk(alone.finish(BY_STUDENT, selfSaid, T1));
    expectErr(say(alone, 'Нет'), code);
    // Слова записал он сам, а сказала Гульнара.
    const asked = [
      { ...byMentor, personId: STUDENT, wordsOf: { name: 'Гульнара' } },
    ] as OpenRound['asked'];
    const recorded = openedRound({ asked });
    expectOk(recorded.finish(BY_MENTOR, told(STUDENT), T1));
    expectOk(say(recorded, 'Да'));
    expect(recorded.whoseWord(STUDENT).authorIds).toEqual([]);
  });

  it('о ком и кто — он сам и сказавшие о нём, каждый раз', () => {
    const round = closed();
    expect(round.whoseWord(STUDENT)).toEqual({
      ...{ roundId: ROUND, polisId: POLIS },
      ...{ about: [STUDENT], authorIds: [MENTOR] },
    });
  });

  it('больше 20 КБ со всеми редакциями — ANSWER_TOO_LONG, прежнее цело', () => {
    const round = closed();
    const long = (letter: string) => letter.repeat(4000);
    expectOk(say(round, long('а')));
    expectOk(say(round, long('б')));
    expectErr(say(round, long('в')), 'ANSWER_TOO_LONG');
    expect(round.ownWords[0]?.text).toBe(long('б'));
  });

  it('стёр — день и прежнее; повтор безвреден, сказать можно заново', () => {
    const round = closed();
    expectErr(round.eraseOwnWord(STUDENT, T2), 'ROUND_NO_OWN_WORD');
    expectOk(say(round, 'Раз'));
    expectOk(say(round, 'Два', T2 + 1));
    expectOk(round.eraseOwnWord(STUDENT, T2 + 2));
    const previous = [
      { text: 'Раз', at: T2, until: T2 + 1 },
      { text: 'Два', at: T2 + 1, until: T2 + 2, erased: true as const },
    ];
    const erased = { personId: STUDENT, at: T2 + 1, erasedAt: T2 + 2 };
    expect(round.ownWords).toEqual([{ ...erased, previous }]);
    const { version } = round;
    expectOk(round.eraseOwnWord(STUDENT, T2 + 3));
    expect(round.version).toBe(version);
    expectErr(round.eraseOwnWord(SECOND, T2), 'ROUND_NO_OWN_WORD');
    expect(expectOk(say(round, 'Два', T2 + 4))).toEqual({ changed: true });
    expect(round.ownWords).toEqual([
      { personId: STUDENT, text: 'Два', at: T2 + 4, previous },
    ]);
  });
});

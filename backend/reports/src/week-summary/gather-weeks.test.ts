import { beforeEach, describe, expect, it } from 'bun:test';
import {
  ListDealStepsUcDef,
  ListDealsUcDef,
  ListDealTasksUcDef,
} from '@polis/domain/projects/contract';
import { CoreErrors, ok } from 'dmg-core';
import { expectOk, testUuid } from 'dmg-core/testing';
import {
  COMPANY,
  DAWN,
  DAY,
  DaySummaryJobStand,
  HOUR,
  NESTED,
  PAY,
  REFUND,
  SITE,
  SITE_DEAL,
  VERA,
} from '../day-summary/job/day-summary-job.fixture';
import { causeOf } from './week-gathering';
import { weekIdOf } from './week-id';

/** Понедельник 18 января: в 5:00 кончился последний день недели… */
const END = DAWN + 7 * DAY;
/** …а в 9:00 её собирают. */
const GATHER = END + 4 * HOUR;
const [MONDAY, SUNDAY] = ['2027-01-11', '2027-01-17'];
/** Отдел между компанией и проектом. */
const DEPT = testUuid('dept');

let stand: DaySummaryJobStand;
beforeEach(() => {
  stand = new DaySummaryJobStand();
  for (const id of [COMPANY, NESTED]) stand.collectedUpTo(DAWN, id);
});
const run = async (at: number) => expectOk(await stand.run(at));
/** Дни с `first` по `last`, считая с понедельника, каждый — в свой час. */
const days = async (first = 1, last = 7) => {
  for (let day = first; day <= last; day++) await run(DAWN + day * DAY);
};
const gather = async (at = GATHER) => {
  await days();
  return run(at);
};
/** Чьи недели записаны, кроме тихих. */
const busy = () =>
  stand.weekRepo.saved
    .filter(({ quiet }) => !quiet)
    .map(({ goalId, polisId }) => goalId ?? polisId)
    .toSorted();
const deedsOf = (place: string) => stand.weeksOf(place)[0]?.deeds;
const enteredIn = (place: string) =>
  stand.weeksOf(place).map(({ entered }) => entered?.length);
const change = (projectId: string, to: object) => {
  const deal = stand.deals.find((one) => one.projectId === projectId);
  Object.assign(deal ?? {}, to);
};
const changePolis = (polisId: string, to: object) =>
  Object.assign(stand.polises.find((p) => p.polisId === polisId) ?? {}, to);
/** По записи об этом деле в понедельник и во вторник. */
const twoDays = (projectId: string) => {
  for (const n of [0, 1]) {
    stand.work(`${projectId}-${n}`, projectId, DAWN + n * DAY + HOUR);
  }
};
/** Цели прямо в проекте, у каждой по два дня. */
const manyGoals = (count: number) => {
  for (let i = 0; i < count; i++) {
    const projectId = testUuid(`goal ${i}`);
    stand.deals.push({ ...{ projectId, name: `Цель ${i}`, polisId: SITE } });
    twoDays(projectId);
  }
};

describe('неделя — чем собирается', () => {
  it('О135: проект, цель и вложенная — по отчёту из дел; компании и отделу — нет', async () => {
    const dept = { polisId: DEPT, name: 'Отдел', kind: 'department' };
    stand.polises.push({ ...dept, parentId: COMPANY });
    changePolis(SITE, { parentId: DEPT });
    twoDays(REFUND);
    await gather();
    expect(busy()).toEqual([PAY, REFUND, SITE].toSorted());
    expect(stand.weekRepo.saved).toHaveLength(3);
    const [pay, ...more] = stand.weeksOf(PAY);
    expect(more).toEqual([]);
    expect(pay).toMatchObject({
      uuid: weekIdOf({ polisId: SITE, goalId: PAY }, SUNDAY),
      ...{ polisId: SITE, goalId: PAY, from: MONDAY, to: SUNDAY },
      ...{ startsAt: DAWN, endsAt: END, timeZone: 'Asia/Oral' },
      ...{ made: 'deeds', days: [], weeks: [] },
      entered: [0, 1].map((n) => ({
        ...{ kind: 'work', id: testUuid(`${REFUND}-${n}`) },
      })),
      deeds: { goals: [{ goalId: REFUND, count: 2 }], count: 2 },
    });
    expect(stand.weeksOf(SITE)[0]?.standing).toEqual({
      ...{ due: '2027-02-01', accepted: 3, total: 5 },
    });
    expect(stand.weeksUpTo()).toBe(SUNDAY);
  });

  it('итогов дней нет — неделя полная: складывают её из дел', async () => {
    twoDays(PAY);
    await days();
    stand.repo.findByPolis = async () => [];
    await run(GATHER);
    expect(enteredIn(PAY)).toEqual([2]);
    expect(deedsOf(PAY)?.topics).toHaveLength(2);
  });

  it('задачи — и открытые, и сделанные: у цели — списком, у проекта — «Текущие» числом', async () => {
    const goal = { projectId: PAY, name: 'Оплата' };
    stand.task('чек', DAWN + HOUR);
    stand.task('касса', DAWN + DAY);
    Object.assign(stand.tasks[1] ?? {}, { goal });
    stand.open('сверка', { goalId: PAY });
    stand.open('уборка');
    await gather();
    expect(deedsOf(PAY)?.tasks).toMatchObject({
      done: [{ text: 'касса' }],
      open: [{ text: 'сверка' }],
      ...{ doneTotal: 1, total: 2 },
    });
    expect(deedsOf(SITE)?.outside?.tasks).toEqual({ done: 1, open: 1 });
  });

  it('состояние цели — на конец недели, а не на час сборки', async () => {
    const [started, submitted] = [DAWN + DAY, END + HOUR].map((at) => ({
      ...{ at, by: VERA },
    }));
    stand.steps.set(REFUND, { started, submitted });
    await gather();
    expect(deedsOf(REFUND)?.state).toMatchObject({
      ...{ step: 'started', at: DAWN + DAY },
    });
  });

  it('О161: неделя без дел — тихая у всего открытого, и пустота видна', async () => {
    stand.open('уборка');
    await gather();
    expect(stand.weeksUpTo()).toBe(SUNDAY);
    expect(stand.weekRepo.saved).toHaveLength(3);
    expect(busy()).toEqual([]);
    expect(deedsOf(PAY)).toMatchObject({ count: 0, goalsTotal: 1 });
    expect(enteredIn(PAY)).toEqual([0]);
  });

  it('О137: прислали о цели — своего отчёта нет ни у неё, ни под ней, а у проекта есть', async () => {
    twoDays(REFUND);
    stand.sentWeek('сами расскажем', { goalId: PAY });
    await gather();
    expect(busy()).toEqual([SITE]);
    expect(stand.weekRepo.saved).toHaveLength(1);
    expect(deedsOf(SITE)?.goals).toMatchObject([
      { goalId: PAY, brief: 'сами расскажем' },
    ]);
  });

  it('прислали, пока цель была в другом полисе, — её отчёт и теперь он', async () => {
    stand.sentWeek('сами расскажем', { polisId: NESTED, goalId: PAY });
    await gather();
    expect(stand.weeksOf(PAY)).toEqual([]);
  });

  it('О140: присланное о человеке отчёта цели не заменяет и в него не идёт', async () => {
    twoDays(PAY);
    const personId = testUuid('student');
    stand.sentWeek('ученик старался', { goalId: PAY, personId });
    await gather();
    expect(busy()).toEqual([PAY, SITE].toSorted());
    const saved = stand.weekRepo.saved;
    expect(JSON.stringify(saved)).not.toContain('старался');
  });

  it('О142: записали потом в той же теме без помехи — её больше нет', async () => {
    stand.work('чек', REFUND, DAWN + HOUR, 'Нет ключей');
    stand.work('касса', REFUND, DAWN + HOUR, 'Нет кассы');
    stand.work('ключи', REFUND, DAWN + DAY + HOUR);
    Object.assign(stand.works[2]?.text ?? {}, { topic: 'чек' });
    await gather();
    expect(deedsOf(REFUND)?.blockers).toMatchObject([
      { text: 'Нет кассы', day: MONDAY },
    ]);
  });
});

describe('неделя и метка', () => {
  it('О137: помечено — отчёта нет ни у цели, ни под ней; снаружи — есть', async () => {
    twoDays(REFUND);
    await days();
    await stand.mark(PAY);
    await run(GATHER);
    expect(
      stand.weekRepo.saved.map(({ polisId, goalId }) => goalId ?? polisId),
    ).toEqual([SITE]);
    expect(stand.weeksUpTo()).toBe(SUNDAY);
  });

  it('О138: сняли в четверг — собрана за всю неделю, и дни под меткой', async () => {
    twoDays(PAY);
    await stand.mark(PAY);
    await days(1, 3);
    await stand.mark(PAY, null);
    stand.work('потом', PAY, DAWN + 4 * DAY + HOUR);
    await days(4);
    await run(GATHER);
    expect(enteredIn(PAY)).toEqual([3]);
  });

  it('О138: пометили, пока спрашивали соседей, — отчёта нет', async () => {
    twoDays(PAY);
    await days();
    const { findByPolises } = stand.sentRepo;
    const { findAll } = stand.markRepo;
    const order: string[] = [];
    stand.sentRepo.findByPolises = async (...about) => {
      order.push('присланное');
      return findByPolises.apply(stand.sentRepo, about);
    };
    stand.markRepo.findAll = async () => {
      order.push('метки');
      return findAll.call(stand.markRepo);
    };
    stand.projects.answer(ListDealTasksUcDef, () => {
      order.push('задачи');
      return ok([]);
    });
    await run(GATHER);
    const [first] = order;
    expect([first, order.at(-1)]).toEqual(['задачи', 'метки']);
  });
});

describe('дело закрыли или передали посреди недели', () => {
  it('О141: закрыли в среду — обычный, из сделанного до закрытия', async () => {
    twoDays(PAY);
    await days(1, 2);
    change(PAY, { closed: true });
    stand.steps.set(PAY, { closed: { at: DAWN + 2 * DAY, by: VERA } });
    await days(3);
    await run(GATHER);
    expect(enteredIn(PAY)).toEqual([2]);
    expect(deedsOf(PAY)?.state?.step).toBe('accepted');
  });

  it('закрыли до недели и больше не трогали — отчёта нет', async () => {
    change(REFUND, { closed: true });
    stand.steps.set(REFUND, { closed: { at: DAWN - DAY, by: VERA } });
    await gather();
    expect(stand.weeksOf(REFUND)).toEqual([]);
  });

  it('О141: цель стала проектом — один отчёт, у полиса, со всем записанным цели', async () => {
    const own = testUuid('own');
    twoDays(PAY);
    await days(1, 2);
    const polis = { polisId: own, name: 'Касса', kind: 'project' };
    stand.polises.push({ ...polis, parentId: COMPANY });
    change(PAY, { polisId: own, ownPolisId: own });
    stand.work('потом', PAY, DAWN + 3 * DAY + HOUR);
    await days(3);
    await run(GATHER);
    expect(stand.weeksOf(PAY)).toEqual([]);
    expect(enteredIn(own)).toEqual([3]);
  });

  it('О141: передали в другую компанию — кладёт новая, одна', async () => {
    twoDays(PAY);
    await days(1, 2);
    change(PAY, { polisId: NESTED });
    stand.work('потом', PAY, DAWN + 3 * DAY + HOUR);
    await days(3);
    await run(GATHER);
    const [week, ...more] = stand.weeksOf(PAY);
    expect(more).toEqual([]);
    expect([week?.polisId, week?.entered?.length]).toEqual([NESTED, 3]);
  });
});

describe('отдел стал компанией в пятницу', () => {
  const weeks = async () => {
    const dept = { polisId: DEPT, name: 'Отдел', kind: 'department' };
    stand.polises.push({ ...dept, parentId: COMPANY });
    changePolis(SITE, { parentId: DEPT });
    for (let day = 0; day < 7; day++) {
      stand.work(`день ${day}`, PAY, DAWN + day * DAY + HOUR);
    }
    for (let day = 1; day <= 7; day++) {
      if (day === 5) changePolis(DEPT, { kind: 'company' });
      await run(DAWN + day * DAY);
      await run(DAWN + day * DAY + 4 * HOUR);
    }
    return stand.weeksOf(PAY).map(({ from, to, entered }) => ({
      ...{ from, to, entered: entered?.length },
    }));
  };
  const whole = { from: MONDAY, to: SUNDAY, entered: 7 };

  it('один отчёт, за все дни', async () => {
    expect(await weeks()).toEqual([whole]);
  });

  it('прежняя компания свою неделю уже собрала — отчётов два', async () => {
    stand.setWeek(5, 9, DAWN + HOUR);
    const early = { from: MONDAY, to: '2027-01-14', entered: 4 };
    expect(await weeks()).toEqual([early, whole]);
  });
});

/** Пока `step`, отчёты не пишутся: неделя начата, но не собрана. */
const failing = async (step: () => Promise<unknown>) => {
  const { save } = stand.weekRepo;
  stand.weekRepo.save = async () => {
    throw new Error('нет места');
  };
  await step();
  stand.weekRepo.save = save;
};

describe('когда собирать неделю', () => {
  it('до своего часа — ничего; второй прогон ничего не пишет', async () => {
    twoDays(PAY);
    await days();
    expect(await run(GATHER - 1)).toEqual({ processed: 0, failed: 0 });
    expect(stand.weekRepo.saved).toEqual([]);
    await run(GATHER);
    expect(await run(GATHER + HOUR)).toEqual({ processed: 0, failed: 0 });
  });

  it('О144: день и неделя в один час — одним прогоном, день первым', async () => {
    stand.setWeek(1, 5, DAWN + HOUR);
    twoDays(PAY);
    stand.work('в воскресенье', PAY, DAWN + 6 * DAY + HOUR);
    await days();
    expect(enteredIn(PAY)).toEqual([3]);
    expect(stand.weeksUpTo()).toBe(SUNDAY);
  });

  it('О161: первый прогон прошлой недели не собирает, обещает эту', async () => {
    stand = new DaySummaryJobStand();
    await run(DAWN + 5 * HOUR);
    expect([stand.weeksUpTo(), stand.weekRepo.saved]).toEqual([
      ...['2027-01-10', []],
    ]);
    twoDays(PAY);
    await gather();
    // И день, что шёл до первого запуска: его итога нет, а записи есть.
    expect(enteredIn(PAY)).toEqual([2]);
  });

  it('О146: стоял шесть часов — собрал; стоял две недели — только последнюю', async () => {
    twoDays(PAY);
    await days();
    await run(GATHER + 6 * HOUR);
    expect(stand.weeksOf(PAY)).toHaveLength(1);
    for (const day of [8, 20]) {
      stand.work(`день ${day}`, PAY, DAWN + day * DAY + HOUR);
    }
    await run(GATHER + 14 * DAY);
    expect(stand.weeksOf(PAY).map(({ to }) => to)).toEqual([
      ...[SUNDAY, '2027-01-31'],
    ]);
    expect(stand.weeksUpTo()).toBe('2027-01-31');
  });

  it('О146: стоял четыре дня внутри недели — вошло и то, чьих итогов дня нет', async () => {
    for (let day = 0; day < 7; day++) {
      stand.work(`день ${day}`, PAY, DAWN + day * DAY + HOUR);
    }
    await days(1, 1);
    await days(6);
    await run(GATHER);
    expect(stand.of(PAY)).toHaveLength(5);
    expect(enteredIn(PAY)).toEqual([7]);
  });

  it('О146: начатая до простоя дособрана, за ней — последняя прошедшая', async () => {
    twoDays(PAY);
    await days();
    await failing(() => run(GATHER));
    stand.work('потом', PAY, DAWN + 20 * DAY + HOUR);
    await run(GATHER + 14 * DAY);
    expect(stand.weeksOf(PAY).map(({ to, quiet }) => [to, quiet])).toEqual([
      [SUNDAY, undefined],
      ['2027-01-31', undefined],
    ]);
  });

  it('О148: день недели сменили, пока собирали, — эта по прежнему, следующая встык', async () => {
    twoDays(PAY);
    await days();
    await failing(() => run(GATHER));
    stand.setWeek(5, 9, GATHER + 1);
    await run(GATHER + HOUR);
    expect(stand.weeksOf(PAY)).toMatchObject([{ from: MONDAY, to: SUNDAY }]);
    stand.work('потом', PAY, END + HOUR);
    await days(8, 11);
    await run(DAWN + 11 * DAY + 4 * HOUR);
    expect(stand.weeksOf(PAY)[1]).toMatchObject({
      ...{ from: '2027-01-18', to: '2027-01-21' },
    });
  });

  it('час дня сменили посреди недели — миги недели прежние, по итогам дней', async () => {
    twoDays(PAY);
    await days(1, 6);
    stand.setHour(19, DAWN + 6 * DAY + HOUR);
    stand.work('вечером', PAY, DAWN + 6 * DAY + 2 * HOUR);
    await run(DAWN + 6 * DAY + 14 * HOUR);
    await run(GATHER);
    expect(stand.weeksOf(PAY)).toMatchObject([
      { startsAt: DAWN, endsAt: DAWN + 6 * DAY + 14 * HOUR },
    ]);
  });
});

describe('неделя и сбои', () => {
  it('О147: два процесса разом — по одному отчёту', async () => {
    manyGoals(3);
    await days();
    for (const res of await Promise.all([
      stand.run(GATHER),
      stand.run(GATHER),
    ])) {
      expectOk(res);
    }
    expect(stand.weekRepo.saved).toHaveLength(6);
    expect(stand.weeksUpTo()).toBe(SUNDAY);
  });

  it('О147: часть не записалась — ждёт её одну, записанных не меняет', async () => {
    manyGoals(5);
    await days();
    const id = weekIdOf({ polisId: SITE, goalId: PAY }, SUNDAY);
    const { save } = stand.weekRepo;
    stand.weekRepo.save = async (week) => {
      if (week.uuid === id) throw new Error('нет места');
      await save.call(stand.weekRepo, week);
    };
    expect((await run(GATHER)).failed).toBe(1);
    expect([stand.weekRepo.saved.length, stand.weeksUpTo()]).toEqual([
      ...[7, '2027-01-10'],
    ]);
    const before = stand.weeksOf(SITE)[0];
    stand.weekRepo.save = save;
    stand.work('поздно', SITE_DEAL, DAWN + HOUR);
    await run(GATHER + HOUR);
    expect([stand.weekRepo.saved.length, stand.weeksUpTo()]).toEqual([
      ...[8, SUNDAY],
    ]);
    expect(stand.weeksOf(SITE)[0]).toEqual(before);
  });

  it('пока писали, другой прогон закрыл неделю — второй раз не закрываем', async () => {
    twoDays(PAY);
    await days();
    await failing(() => run(GATHER));
    const { findAll } = stand.markRepo;
    let isFirst = true;
    stand.markRepo.findAll = async () => {
      if (isFirst) {
        isFirst = false;
        await run(GATHER + 7 * DAY);
      }
      return findAll.call(stand.markRepo);
    };
    await run(GATHER + 7 * DAY);
    const NEXT = '2027-01-24';
    expect(stand.weeksOf(PAY).map(({ to }) => to)).toEqual([SUNDAY, NEXT]);
    expect(stand.weeksUpTo()).toBe(NEXT);
  });

  it('в журнал — где упало, а не строка из сообщения, похожая на место', () => {
    const said = causeOf(new TypeError('плохо\n  at слова человека'));
    expect(said).toMatch(/^TypeError at /);
    expect(said).not.toContain('слова');
    expect(causeOf('слова')).toBe('не ошибка');
  });

  it('в журнал — причина строкой; вложенная ошибка со словами — нет', () => {
    const because = (cause: unknown) => causeOf(new Error('нет', { cause }));
    expect(because('timeout')).toMatch(/^Error timeout at /);
    expect(because(new Error('слова человека'))).toMatch(/^Error at /);
  });

  it('отчёт не записался — неделя ждёт', async () => {
    twoDays(PAY);
    await days();
    const id = weekIdOf({ polisId: SITE, goalId: PAY }, SUNDAY);
    stand.weekRepo.failOn(id);
    expect((await run(GATHER)).failed).toBe(1);
    expect(stand.weeksUpTo()).toBe('2027-01-10');
  });

  it('неделя не закрылась — сбой в отчёте прогона, закроет следующий', async () => {
    twoDays(PAY);
    await days();
    await failing(() => run(GATHER));
    const { save } = stand.companyWeekRepo;
    stand.companyWeekRepo.save = async () => {
      throw new Error('нет места');
    };
    expect((await run(GATHER + HOUR)).failed).toBe(1);
    expect(stand.weeksUpTo()).toBe('2027-01-10');
    stand.companyWeekRepo.save = save;
    expect((await run(GATHER + 2 * HOUR)).failed).toBe(0);
    expect([stand.weeksOf(PAY).length, stand.weeksUpTo()]).toEqual([1, SUNDAY]);
  });

  it('последний день не собран — неделя ждёт его', async () => {
    twoDays(PAY);
    for (const name of ['а', 'б']) {
      stand.work(name, PAY, DAWN + 6 * DAY + HOUR);
    }
    await days(1, 6);
    const fix = stand.breakSaves();
    await run(GATHER);
    expect([stand.weekRepo.saved, stand.weeksUpTo()]).toEqual([
      ...[[], '2027-01-10'],
    ]);
    fix();
    await run(GATHER + HOUR);
    expect(enteredIn(PAY)).toEqual([4]);
  });

  it.each([
    ['дела', ListDealsUcDef],
    ['ход дел', ListDealStepsUcDef],
    ['задачи', ListDealTasksUcDef],
  ])(
    '«Проекты» не отдали %s — в отчёте прогона сбой, неделя не потеряна',
    async (_what, def) => {
      twoDays(PAY);
      await days();
      const down = () => CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'x' });
      stand.projects.answer(def, down);
      expect((await run(GATHER)).failed).toBeGreaterThan(0);
      expect(stand.weeksUpTo()).toBe('2027-01-10');
    },
  );

  /** Запись в компании-соседке: её итог дня и есть предмет проверки. */
  const nextDoor = () => {
    const lesson = testUuid('lesson');
    changePolis(NESTED, { ownerApp: 'school' });
    stand.deals.push({
      ...{ projectId: lesson, name: 'Урок', polisId: NESTED },
    });
    stand.work('урок', lesson, DAWN + 6 * DAY + HOUR);
    return () => [
      stand.upTo(NESTED),
      stand.notices().length,
      stand.weeksOf(lesson).length,
    ];
  };
  const logged = () => JSON.stringify(stand.ctx.logs);
  const SAID = 'слова человека';

  it('не прочлась неделя одной компании — дни у всех собраны, весть ушла, соседняя неделя сложена', async () => {
    twoDays(PAY);
    stand.work('под конец', PAY, DAWN + 6 * DAY + HOUR);
    const near = nextDoor();
    await days(1, 6);
    const { findById } = stand.companyWeekRepo;
    stand.companyWeekRepo.findById = async (id) => {
      if (id === COMPANY) throw new TypeError(SAID);
      return findById.call(stand.companyWeekRepo, id);
    };
    const before = stand.notices().length;
    expect((await run(GATHER)).failed).toBeGreaterThan(0);
    expect(near()).toEqual([END, before + 2, 1]);
    expect(stand.upTo()).toBe(END);
    expect(logged()).toContain(
      `Весть компании ${COMPANY} без недели: TypeError`,
    );
    expect(logged()).not.toContain(SAID);
    stand.companyWeekRepo.findById = findById;
    await run(GATHER + HOUR);
    expect(stand.weeksOf(PAY)).toHaveLength(1);
  });

  it('не прочлась присланная неделя первой компании — у соседней дни собраны и весть ушла', async () => {
    twoDays(PAY);
    const near = nextDoor();
    await days(1, 6);
    const { findByPolises } = stand.sentRepo;
    stand.sentRepo.findByPolises = async (ids, from, to) => {
      if (ids.includes(SITE)) throw new TypeError(SAID);
      return findByPolises.call(stand.sentRepo, ids, from, to);
    };
    const before = stand.notices().length;
    expect((await run(GATHER)).failed).toBe(1);
    expect(near()).toEqual([END, before + 1, 1]);
    expect([stand.upTo(), stand.weeksUpTo()]).toEqual([END, '2027-01-10']);
    expect(logged()).toContain(`Неделя компании ${COMPANY} не идёт: TypeError`);
    expect(logged()).not.toContain(SAID);
    stand.sentRepo.findByPolises = findByPolises;
    await run(GATHER + HOUR);
    expect([stand.weeksOf(PAY).length, stand.weeksUpTo()]).toEqual([1, SUNDAY]);
  });
});

describe('этим днём кончается неделя', () => {
  const weekId = weekIdOf({ polisId: COMPANY }, SUNDAY);
  const about = { weekId, from: MONDAY, to: SUNDAY };
  const awaited = {
    ...about,
    gatherAt: GATHER,
    waitUntil: GATHER + 3.5 * HOUR,
  };
  const span = { from: '2027-01-01', to: '2027-01-31' };
  const readOf = async (place: { polisId: string } | { goalId: string }) => {
    const { summaries } = expectOk(await stand.list({ ...place, ...span }));
    return summaries.map(({ day, week }) => [day, week]);
  };
  const read = (polisId: string) => readOf({ polisId });
  beforeEach(() => {
    for (const day of [5, 6]) {
      stand.work(`день ${day}`, SITE_DEAL, DAWN + day * DAY + HOUR);
    }
  });

  it('О149: до сборки — с мигами, после — без них; у проекта поля нет', async () => {
    await days();
    expect(await read(COMPANY)).toEqual([
      ['2027-01-16', undefined],
      [SUNDAY, awaited],
    ]);
    expect((await read(SITE)).map(([, week]) => week)).toEqual([
      ...[undefined, undefined],
    ]);
    await run(GATHER);
    expect((await read(COMPANY))[1]).toEqual([SUNDAY, about]);
  });

  it('О149: закрытая цель, ставшая компанией, — неделя у итогов компании, у прежних своих нет', async () => {
    stand.work('чек', PAY, DAWN + 6 * DAY + HOUR);
    await days();
    change(PAY, { polisId: COMPANY, ownPolisId: COMPANY });
    const expected = [
      ['2027-01-16', undefined],
      [SUNDAY, awaited],
      [SUNDAY, undefined],
    ];
    const sorted = (rows: unknown[][]) =>
      rows.toSorted((a, b) => Number(!a[1]) - Number(!b[1]));
    expect(sorted(await readOf({ goalId: PAY }))).toEqual(sorted(expected));
    const { weeks } = expectOk(await stand.weeks({ goalId: PAY, ...span }));
    const inWeeks = weeks.flatMap(({ days }) =>
      days.flatMap(({ summaries }) =>
        summaries.map(({ day, week }) => [day, week]),
      ),
    );
    expect(sorted(inWeeks)).toEqual(sorted(expected));
  });

  it('О144: в вести о последнем дне — неделя; о прочих её нет', async () => {
    await days();
    expect(
      stand.notices().map((notice) => Reflect.get(notice, 'week')),
    ).toEqual([undefined, awaited]);
  });

  it('О149: последний день — «Данных нет»: неделя названа и у него', async () => {
    await stand.mark(COMPANY);
    await days();
    expect((await read(COMPANY)).at(-1)).toEqual([SUNDAY, awaited]);
    expect(stand.notices()).toEqual([]);
  });
});

import { beforeEach, describe, expect, it } from 'bun:test';
import { ListDealsUcDef } from '@polis/domain/projects/contract';
import { CoreErrors, err } from 'dmg-core';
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
  // Пересказ выключен, но устройство его живёт: проверяем с ним.
  stand.isWeekRetold = true;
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
const asked = () => stand.askedWeeks.map(({ name }) => name).toSorted();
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
  it('О135: проект, цель и вложенная — по отчёту из своих дней; компании и отделу — нет', async () => {
    const dept = { polisId: DEPT, name: 'Отдел', kind: 'department' };
    stand.polises.push({ ...dept, parentId: COMPANY });
    changePolis(SITE, { parentId: DEPT });
    twoDays(REFUND);
    await gather();
    expect(asked()).toEqual(['Возврат', 'Оплата', 'Сайт']);
    expect(stand.weekRepo.saved).toHaveLength(3);
    const [pay, ...more] = stand.weeksOf(PAY);
    expect(more).toEqual([]);
    expect(pay).toMatchObject({
      uuid: weekIdOf({ polisId: SITE, goalId: PAY }, SUNDAY),
      ...{ polisId: SITE, goalId: PAY, from: MONDAY, to: SUNDAY },
      ...{ startsAt: DAWN, endsAt: END, timeZone: 'Asia/Oral' },
      ...{ made: 'model', model: 'поддельная', weeks: [] },
      words: { text: 'Неделя: Оплата', blockers: [] },
      days: stand.of(PAY).map(({ uuid }) => uuid),
    });
    expect(stand.weeksOf(SITE)[0]?.standing).toEqual({
      ...{ due: '2027-02-01', accepted: 3, total: 5 },
    });
    expect(stand.weeksUpTo()).toBe(SUNDAY);
  });

  it('О136: день один — его слова без модели; дней нет — отчёта нет', async () => {
    stand.work('чек', PAY, DAWN + HOUR);
    await gather();
    expect(stand.weeksOf(PAY)).toMatchObject([
      { made: 'day', words: { text: 'Сделали чек' } },
    ]);
    expect(stand.weeksOf(REFUND)).toEqual([]);
    expect(stand.askedWeeks).toEqual([]);
  });

  it('О136: день один, но прислана неделя о месте внутри — пересказ', async () => {
    stand.work('чек', PAY, DAWN + HOUR);
    stand.sentWeek('вернули деньги', { goalId: REFUND });
    await gather();
    expect(asked()).toEqual(['Оплата', 'Сайт']);
    expect(stand.askedWeeks[0]?.text).toContain('вернули деньги');
    expect(stand.weeksOf(PAY)[0]?.weeks).toEqual([testUuid('вернули деньги')]);
  });

  it('О137: прислали о цели — своего отчёта о ней нет, о проекте есть', async () => {
    twoDays(PAY);
    stand.sentWeek('сами расскажем', { goalId: PAY });
    await gather();
    expect(asked()).toEqual(['Сайт']);
    expect(stand.weeksOf(PAY)).toEqual([]);
  });

  it('О140: присланное о человеке отчёта цели не заменяет и модели не уходит', async () => {
    twoDays(PAY);
    const personId = testUuid('student');
    stand.sentWeek('ученик старался', { goalId: PAY, personId });
    await gather();
    expect(asked()).toEqual(['Оплата', 'Сайт']);
    expect(JSON.stringify(stand.askedWeeks)).not.toContain('старался');
  });

  it('О142: записали потом в той же теме без помехи — она живая', async () => {
    stand.work('чек', PAY, DAWN + HOUR, 'Нет ключей');
    stand.work('ключи', PAY, DAWN + DAY + HOUR);
    const [, second] = stand.works;
    Object.assign(second?.text ?? {}, { topic: 'чек' });
    await gather();
    const [blocker] = stand.weeksOf(PAY)[0]?.words.blockers ?? [];
    expect(blocker).toMatchObject({ text: 'Нет ключей', day: MONDAY });
    expect(blocker?.maybeCleared).toBeUndefined();
  });

  it('О142: сняли тем же днём — «возможно, снята», с днём и записью итога', async () => {
    stand.work('чек', PAY, DAWN + HOUR, 'Нет ключей');
    stand.work('ключи', PAY, DAWN + 2 * HOUR);
    const [, second] = stand.works;
    Object.assign(second?.text ?? {}, { topic: 'чек' });
    stand.work('назавтра', PAY, DAWN + DAY + HOUR);
    await gather();
    expect(stand.weeksOf(PAY)[0]?.words.blockers).toMatchObject([
      {
        ...{ text: 'Нет ключей', day: MONDAY },
        maybeCleared: {
          ...{ day: MONDAY, entry: { kind: 'work', id: testUuid('ключи') } },
        },
      },
    ]);
  });

  it('пересказ не включали — перечень по дням, модель о неделе не звали', async () => {
    delete stand.isWeekRetold;
    twoDays(PAY);
    await gather();
    expect(stand.askedWeeks).toEqual([]);
    const [pay] = stand.weeksOf(PAY);
    expect(pay?.words.text).toBe(
      [`12 января: Сделали ${PAY}-1`, `11 января: Сделали ${PAY}-0`].join('\n'),
    );
    expect([pay?.made, pay?.model]).toEqual(['list', undefined]);
    expect([pay?.days.length, stand.weeksUpTo()]).toEqual([2, SUNDAY]);
  });
});

describe('неделя и метка', () => {
  it('О137: помечено — отчёта нет, и модель не звали; снаружи — есть', async () => {
    twoDays(REFUND);
    await days();
    await stand.mark(PAY);
    await run(GATHER);
    expect(asked()).toEqual(['Сайт']);
    expect(stand.weekRepo.saved).toHaveLength(1);
    expect(stand.weeksUpTo()).toBe(SUNDAY);
  });

  it('О138: пометили, пока модель отвечала, — ответ не записан; неделя обработана', async () => {
    twoDays(PAY);
    await days();
    const { answerWeek } = stand;
    stand.answerWeek = async (name) => {
      if (name === 'Оплата') await stand.mark(PAY);
      return answerWeek(name);
    };
    await run(GATHER);
    expect(asked()).toEqual(['Оплата', 'Сайт']);
    expect(stand.weeksOf(PAY)).toEqual([]);
    expect(stand.weeksOf(SITE)).toHaveLength(1);
    expect(stand.weeksUpTo()).toBe(SUNDAY);
  });

  it('О138: сняли в четверг — собрана за всю неделю', async () => {
    twoDays(PAY);
    await stand.mark(PAY);
    await days(1, 3);
    await stand.mark(PAY, null);
    stand.work('потом', PAY, DAWN + 4 * DAY + HOUR);
    await days(4);
    await run(GATHER);
    // Пока стояла метка, итогов со словами у цели не было.
    expect(stand.weeksOf(PAY)[0]?.days).toHaveLength(1);
  });

  it('сняли, пока собирали другие, — собрана в этот же прогон', async () => {
    twoDays(PAY);
    await days();
    await stand.mark(PAY);
    const { answerWeek } = stand;
    stand.answerWeek = async (name) => {
      await stand.mark(PAY, null);
      return answerWeek(name);
    };
    await run(GATHER);
    expect([asked(), stand.weeksUpTo()]).toEqual([['Оплата', 'Сайт'], SUNDAY]);
    expect(stand.weeksOf(PAY)).toHaveLength(1);
  });
});

describe('дело закрыли или передали посреди недели', () => {
  it('О141: закрыли в среду — обычный, из дней до закрытия', async () => {
    twoDays(PAY);
    await days(1, 2);
    change(PAY, { closed: true });
    await days(3);
    await run(GATHER);
    expect(stand.weeksOf(PAY)[0]?.days).toHaveLength(2);
  });

  it('О141: цель стала проектом — один отчёт, у полиса, со днями цели', async () => {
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
    const [week, ...more] = stand.weeksOf(own);
    expect(more).toEqual([]);
    expect(week?.days).toEqual(
      [...stand.of(PAY), ...stand.of(own)].map(({ uuid }) => uuid),
    );
    expect(week?.days).toHaveLength(3);
  });

  it('О141: передали в другую компанию — кладёт новая, из всех дней', async () => {
    twoDays(PAY);
    await days(1, 2);
    change(PAY, { polisId: NESTED });
    stand.work('потом', PAY, DAWN + 3 * DAY + HOUR);
    await days(3);
    await run(GATHER);
    const [week, ...more] = stand.weeksOf(PAY);
    expect(more).toEqual([]);
    expect([week?.polisId, week?.days.length]).toEqual([NESTED, 3]);
    // У прежнего проекта сделанное до передачи осталось.
    expect(stand.weeksOf(SITE)[0]?.days).toHaveLength(2);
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
    return stand.weeksOf(PAY).map(({ from, to, days }) => ({
      ...{ from, to, days: days.length },
    }));
  };
  const whole = { from: MONDAY, to: SUNDAY, days: 7 };

  it('один отчёт, из всех дней', async () => {
    expect(await weeks()).toEqual([whole]);
  });

  it('прежняя компания свою неделю уже собрала — отчётов два', async () => {
    stand.setWeek(5, 9, DAWN + HOUR);
    const early = { from: MONDAY, to: '2027-01-14', days: 4 };
    expect(await weeks()).toEqual([early, whole]);
  });
});

describe('когда собирать неделю', () => {
  it('до своего часа — ничего; второй прогон ничего не пишет', async () => {
    twoDays(PAY);
    await days();
    expect(await run(GATHER - 1)).toEqual({ processed: 0, failed: 0 });
    expect(stand.weekRepo.saved).toEqual([]);
    await run(GATHER);
    expect(await run(GATHER + HOUR)).toEqual({ processed: 0, failed: 0 });
  });

  it('начатая ждёт модель — следующий прогон расписания не переписывает', async () => {
    twoDays(PAY);
    await days();
    stand.answerWeek = async () => err('нет ответа');
    await run(GATHER);
    const begun = stand.companyWeekRepo.restoredOrThrow(COMPANY).snapshot();
    await run(GATHER + HOUR);
    expect(stand.companyWeekRepo.restoredOrThrow(COMPANY).snapshot()).toEqual(
      begun,
    );
  });

  it('О144: день и неделя в один час — одним прогоном, день первым', async () => {
    stand.setWeek(1, 5, DAWN + HOUR);
    twoDays(PAY);
    stand.work('в воскресенье', PAY, DAWN + 6 * DAY + HOUR);
    await days();
    expect(stand.weeksOf(PAY)[0]?.days).toHaveLength(3);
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
    // Дня, что шёл до первого запуска, нет: собирать начали позже.
    expect(stand.weeksOf(PAY)).toHaveLength(1);
  });

  it('О161: неделя без дел — обработана, отчётов нет', async () => {
    await gather();
    expect([stand.weeksUpTo(), stand.weekRepo.saved]).toEqual([SUNDAY, []]);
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

  it('О146: стоял четыре дня внутри недели — из собранного', async () => {
    for (let day = 0; day < 7; day++) {
      stand.work(`день ${day}`, PAY, DAWN + day * DAY + HOUR);
    }
    await days(1, 1);
    await days(6);
    await run(GATHER);
    // Вторник и среда пропущены: догоняют три последних дня.
    expect(stand.weeksOf(PAY)[0]?.days).toHaveLength(5);
  });

  it('О146: начатая до простоя дособрана, за ней — последняя прошедшая', async () => {
    twoDays(PAY);
    await days();
    stand.answerWeek = async () => err('нет ответа');
    await run(GATHER);
    stand.work('потом', PAY, DAWN + 20 * DAY + HOUR);
    await run(GATHER + 14 * DAY);
    expect(stand.weeksOf(PAY).map(({ to, made }) => [to, made])).toEqual([
      [SUNDAY, 'list'],
      ['2027-01-31', 'day'],
    ]);
  });

  it('О148: день недели сменили, пока собирали, — эта по прежнему, следующая встык', async () => {
    twoDays(PAY);
    await days();
    const { answerWeek } = stand;
    stand.answerWeek = async () => err('нет ответа');
    await run(GATHER);
    stand.setWeek(5, 9, GATHER + 1);
    stand.answerWeek = answerWeek;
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

describe('неделя, а модель молчит', () => {
  it('О145: десять целей — четыре вызова за прогон, на третьем часу — перечни', async () => {
    manyGoals(9);
    await days();
    stand.answerWeek = async () => err('нет ответа');
    for (const hours of [0, 1, 2]) {
      await run(GATHER + hours * HOUR);
      expect(stand.askedWeeks).toHaveLength(4 * (hours + 1));
    }
    expect([stand.weekRepo.saved, stand.weeksUpTo()]).toEqual([
      ...[[], '2027-01-10'],
    ]);
    await run(GATHER + 3 * HOUR);
    expect(stand.askedWeeks).toHaveLength(16);
    expect(stand.weekRepo.saved.map(({ made }) => made)).toEqual(
      Array(10).fill('list'),
    );
    expect(stand.weekRepo.saved[0]?.model).toBeUndefined();
    expect(stand.weeksUpTo()).toBe(SUNDAY);
    const said = JSON.stringify(stand.ctx.logs);
    expect(said).toContain('нет ответа');
    expect(said).not.toContain('Сделали');
  });

  it('О145: молчит и о другой компании — её в этом прогоне не спрашивают', async () => {
    const lesson = testUuid('lesson');
    stand.deals.push({
      ...{ projectId: lesson, name: 'Урок', polisId: NESTED },
    });
    twoDays(PAY);
    twoDays(lesson);
    await days();
    stand.answerWeek = async () => err('нет ответа');
    await run(GATHER);
    expect(asked()).toEqual(['Оплата', 'Сайт']);
    await run(GATHER + 3 * HOUR);
    expect(stand.weeksOf(lesson)).toMatchObject([{ made: 'list' }]);
    expect(asked()).not.toContain('Урок');
  });

  it('О145: ответила обо всех, кроме одной, — ждёт она одна', async () => {
    manyGoals(5);
    await days();
    const { answerWeek } = stand;
    stand.answerWeek = async (name) =>
      name === 'Цель 2' ? err('нет ответа') : answerWeek(name);
    await run(GATHER);
    expect([stand.weekRepo.saved.length, stand.weeksUpTo()]).toEqual([
      ...[5, '2027-01-10'],
    ]);
    stand.askedWeeks.length = 0;
    stand.answerWeek = answerWeek;
    await run(GATHER + HOUR);
    expect([asked(), stand.weeksUpTo()]).toEqual([['Цель 2'], SUNDAY]);
  });

  it('без ответа один вопрос — о другой компании спросили', async () => {
    const lesson = testUuid('lesson');
    stand.deals.push({
      ...{ projectId: lesson, name: 'Урок', polisId: NESTED },
    });
    stand.sentWeek('сами расскажем', { goalId: PAY });
    twoDays(PAY);
    twoDays(lesson);
    await days();
    stand.answerWeek = async () => err('нет ответа');
    await run(GATHER);
    expect(asked()).toEqual(['Сайт', 'Урок']);
  });

  it('без ответа два одиночных подряд — третью компанию не спрашивали', async () => {
    const [shop, lesson, sale] = ['shop', 'lesson', 'sale'].map(testUuid);
    const about = { polisId: shop, name: 'Лавка', kind: 'company' };
    stand.polises.push(about as never);
    stand.collectedUpTo(DAWN, shop);
    stand.deals.push(
      { projectId: lesson, name: 'Урок', polisId: NESTED } as never,
      { projectId: sale, name: 'Продажа', polisId: shop } as never,
    );
    stand.sentWeek('сами расскажем', { goalId: PAY });
    for (const one of [PAY, lesson, sale]) twoDays(one as string);
    await days();
    stand.answerWeek = async () => err('нет ответа');
    await run(GATHER);
    expect(asked()).toEqual(['Сайт', 'Урок']);
    await run(GATHER + 3 * HOUR);
    expect(stand.weeksOf(sale as string)).toMatchObject([{ made: 'list' }]);
  });

  it('ответила не по схеме — это не молчание: остальных спрашиваем', async () => {
    manyGoals(5);
    await days();
    stand.answerWeek = async () => ({ ok: true, value: {} }) as never;
    await run(GATHER);
    expect(stand.askedWeeks).toHaveLength(6);
    expect(stand.weekRepo.saved).toEqual([]);
  });

  it('О145: молчит и о дне, и о неделе — срок общий, на третьем часу встают оба', async () => {
    stand.setWeek(1, 5, DAWN + HOUR);
    for (const name of ['а', 'б']) {
      stand.work(name, PAY, DAWN + 6 * DAY + HOUR);
    }
    stand.work('в', PAY, DAWN + HOUR);
    await days(1, 6);
    stand.silentAbout('Оплата');
    stand.answerWeek = async () => err('нет ответа');
    for (const hours of [0, 1, 2]) await run(END + hours * HOUR);
    expect(stand.askedWeeks).toEqual([]);
    await run(END + 3 * HOUR);
    expect(stand.of(PAY).at(-1)?.made).toBe('list');
    expect(stand.weeksOf(PAY)).toMatchObject([{ made: 'list' }]);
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
    expect(stand.weekRepo.saved).toHaveLength(4);
    expect(stand.weeksUpTo()).toBe(SUNDAY);
  });

  it('О147: упал посреди сборки — о записанных больше не спрашивали', async () => {
    manyGoals(5);
    await days();
    const { answerWeek } = stand;
    let calls = 0;
    stand.answerWeek = async (name) => {
      if (++calls > 4) throw new Error('процесс убит');
      return answerWeek(name);
    };
    expect((await run(GATHER)).failed).toBe(1);
    expect(stand.weekRepo.saved).toHaveLength(4);
    stand.askedWeeks.length = 0;
    stand.answerWeek = answerWeek;
    await run(GATHER + HOUR);
    expect(stand.askedWeeks).toHaveLength(2);
    expect(stand.weekRepo.saved).toHaveLength(6);
  });

  it('пока отвечала модель, другой прогон закрыл неделю и начал следующую — её не закрываем', async () => {
    twoDays(PAY);
    await days();
    const { answerWeek } = stand;
    stand.answerWeek = async () => err('нет ответа');
    await run(GATHER);
    // Дальше стоял до следующего часа недели. О ней модель молчит: начата, но
    // не собрана.
    const NEXT = '2027-01-24';
    stand.work('под конец', PAY, DAWN + 13 * DAY + HOUR);
    stand.week('вернули', { goalId: REFUND, from: '2027-01-18', to: NEXT });
    const oneSilent = async (name: string) =>
      stand.askedWeeks.at(-1)?.text.includes(`"until":"${NEXT}"`)
        ? err('нет ответа')
        : answerWeek(name);
    stand.answerWeek = async (name) => {
      stand.answerWeek = oneSilent;
      await run(GATHER + 7 * DAY);
      return answerWeek(name);
    };
    await run(GATHER + 7 * DAY);
    expect(stand.weeksOf(PAY).map(({ to }) => to)).toEqual([SUNDAY]);
    expect(stand.weeksUpTo()).toBe(SUNDAY);
    stand.answerWeek = answerWeek;
    await run(GATHER + 7 * DAY + HOUR);
    expect(stand.weeksOf(PAY).map(({ to }) => to)).toEqual([SUNDAY, NEXT]);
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

  it('неделя не закрылась — сбой в отчёте прогона, закроет следующий, не спрашивая', async () => {
    twoDays(PAY);
    await days();
    const { answerWeek } = stand;
    stand.answerWeek = async () => err('нет ответа');
    await run(GATHER);
    stand.answerWeek = answerWeek;
    stand.askedWeeks.length = 0;
    const { save } = stand.companyWeekRepo;
    stand.companyWeekRepo.save = async () => {
      throw new Error('нет места');
    };
    expect((await run(GATHER + HOUR)).failed).toBe(1);
    expect(stand.weeksUpTo()).toBe('2027-01-10');
    expect(asked()).toEqual(['Оплата', 'Сайт']);
    stand.companyWeekRepo.save = save;
    expect((await run(GATHER + 2 * HOUR)).failed).toBe(0);
    expect(stand.weeksUpTo()).toBe(SUNDAY);
    expect(asked()).toHaveLength(2);
  });

  it('последний день не собран — неделя ждёт его', async () => {
    twoDays(PAY);
    for (const name of ['а', 'б']) {
      stand.work(name, PAY, DAWN + 6 * DAY + HOUR);
    }
    await days(1, 6);
    const { answer } = stand;
    stand.silentAbout('Оплата');
    await run(GATHER);
    expect([stand.askedWeeks, stand.weeksUpTo()]).toEqual([[], '2027-01-10']);
    stand.answer = answer;
    await run(GATHER + HOUR);
    expect(stand.weeksOf(PAY)[0]?.days).toHaveLength(3);
  });

  it('«Проекты» молчат — в отчёте прогона сбой, неделя не потеряна', async () => {
    twoDays(PAY);
    await days();
    const down = () => CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'x' });
    stand.projects.answer(ListDealsUcDef, down);
    expect((await run(GATHER)).failed).toBeGreaterThan(0);
    expect(stand.weeksUpTo()).toBe('2027-01-10');
  });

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
  const read = async (polisId: string) => {
    const span = { from: '2027-01-01', to: '2027-01-31' };
    const { summaries } = expectOk(await stand.list({ polisId, ...span }));
    return summaries.map(({ day, week }) => [day, week]);
  };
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

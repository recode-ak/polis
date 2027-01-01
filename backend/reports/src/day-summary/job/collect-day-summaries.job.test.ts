import { beforeEach, describe, expect, it } from 'bun:test';
import { ListDoneWorkUcDef } from '@polis/domain/labor/contract';
import { ListPolisesUcDef } from '@polis/domain/polis/contract';
import {
  ListDealStepsUcDef,
  ListDealsUcDef,
  ListDealTasksUcDef,
  ListDoneTasksUcDef,
} from '@polis/domain/projects/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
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
} from './day-summary-job.fixture';

/** Конец дня 11 января: его и собирают. */
const END = DAWN + DAY;

let stand: DaySummaryJobStand;
beforeEach(() => {
  stand = new DaySummaryJobStand();
  for (const id of [COMPANY, NESTED]) stand.collectedUpTo(DAWN, id);
});
const collect = async (at = END) => expectOk(await stand.run(at));
const ids = (row: { entered: readonly { id: string }[] } | undefined) =>
  row?.entered.map(({ id }) => id).toSorted();
const uuids = (...names: string[]) => names.map(testUuid).toSorted();

describe('CollectDaySummariesJob — день', () => {
  it('О40: цель, внешняя цель, проект, компания; id — от места и конца', async () => {
    stand.work('чек', PAY, DAWN + HOUR);
    stand.work('возврат', REFUND, DAWN + 2 * HOUR);
    await collect();
    const [refund, pay, site, company] = [REFUND, PAY, SITE, COMPANY].map(
      (place) => stand.of(place)[0],
    );
    expect(refund).toMatchObject({
      ...{ polisId: SITE, goalId: REFUND, day: '2027-01-11', made: 'deeds' },
      ...{ from: DAWN, to: END, timeZone: 'Asia/Oral' },
      deeds: {
        topics: [{ topic: 'возврат', text: 'Сделали возврат', people: [VERA] }],
      },
    });
    expect(pay?.deeds).toMatchObject({ goals: [{ goalId: REFUND }] });
    for (const row of [pay, site, company]) {
      expect([row?.made, row?.words, row?.model]).toEqual([
        ...['deeds', undefined, undefined],
      ]);
      expect(ids(row)).toEqual(uuids('чек', 'возврат'));
    }
    expect(company?.deeds).toMatchObject({ projects: [{ polisId: SITE }] });
    expect(refund?.uuid).toBe(Bun.randomUUIDv5(String(END), REFUND));
    expect(stand.upTo()).toBe(END);
  });

  it('срок и счёт проекта — от его дела; работа по нему — запись проекта', async () => {
    stand.work('а', SITE_DEAL, DAWN);
    stand.work('б', SITE_DEAL, DAWN + 1);
    await collect();
    const [site] = stand.of(SITE);
    expect(site?.standing).toEqual({
      due: '2027-02-01',
      accepted: 3,
      total: 5,
    });
    expect(site?.goalId).toBeUndefined();
    expect(ids(site)).toEqual(uuids('а', 'б'));
    expect(stand.of(COMPANY)[0]?.standing).toBeUndefined();
  });

  it('счёт — вложенных целей; сделанное без приёмки — отдельно', async () => {
    const goals = { submitted: 1, started: 0, total: 4, stopped: 2 };
    const counts = [
      { ...goals, accepted: 1, done: 2 },
      { ...goals, accepted: 2, done: 0 },
    ];
    for (const [at, count] of counts.entries()) {
      const deal = stand.deals.find(({ projectId }) => projectId === PAY);
      Object.assign(deal ?? {}, { goals: count });
      stand.work(`чек ${at}`, PAY, DAWN + at * DAY);
      await collect(END + at * DAY);
    }
    expect(stand.of(PAY).map(({ standing }) => standing)).toEqual([
      { accepted: 1, done: 2, total: 4 },
      { accepted: 2, total: 4 },
    ]);
  });

  it('все вложенные остановлены — счёта нет, как у дела без вложенных', async () => {
    const none = { accepted: 0, done: 0, submitted: 0, started: 0, total: 0 };
    const deal = stand.deals.find(({ projectId }) => projectId === PAY);
    Object.assign(deal ?? {}, { goals: { ...none, stopped: 2 } });
    stand.work('чек', PAY, DAWN);
    await collect();
    expect(stand.of(PAY).map(({ standing }) => standing)).toEqual([undefined]);
  });

  it('О40: три уровня целей — запись нижней во всех над ней, соседней нет', async () => {
    const [leaf, other] = [testUuid('leaf'), testUuid('other')];
    for (const [projectId, goalId] of [
      [leaf, REFUND],
      [other, PAY],
    ] as const) {
      stand.deals.push({
        ...{ projectId, goalId, name: projectId, polisId: SITE },
      });
    }
    stand.work('бланк', leaf, DAWN + HOUR);
    await collect();
    for (const place of [leaf, REFUND, PAY, SITE, COMPANY]) {
      expect(ids(stand.of(place)[0])).toEqual(uuids('бланк'));
    }
    expect(stand.of(other)).toEqual([]);
  });

  it('О41: пустой день — итога нет, собрано дальше; второй прогон ничего не пишет', async () => {
    expect((await collect()).processed).toBeGreaterThan(0);
    expect([stand.repo.saved.length, stand.upTo()]).toEqual([0, END]);
    expect(await collect(END + HOUR)).toEqual({ processed: 0, failed: 0 });
  });

  it('приняли цель, а записей нет — итог есть у неё и у всех над ней', async () => {
    const closed = { at: DAWN + HOUR, by: VERA };
    stand.steps.set(REFUND, { closed });
    await collect();
    for (const place of [REFUND, PAY, SITE, COMPANY]) {
      expect(stand.of(place)).toMatchObject([{ made: 'deeds', entered: [] }]);
    }
    expect(stand.of(REFUND)[0]?.deeds?.state).toEqual({
      ...{ step: 'accepted', at: DAWN + HOUR, people: [VERA] },
    });
    expect(stand.repo.saved).toHaveLength(4);
  });

  it('одни открытые задачи — итога нет, и вести нет, а день собран', async () => {
    stand.open('Позвонить');
    stand.open('Сверить', { goalId: PAY });
    await collect();
    expect([stand.repo.saved, stand.notices()]).toEqual([[], []]);
    expect(stand.upTo()).toBe(END);
  });

  it('задачи — и цели, и «Текущие» проекта', async () => {
    stand.work('чек', PAY, DAWN + HOUR);
    stand.open('Сверить', { goalId: PAY });
    stand.open('Позвонить');
    await collect();
    const [[pay], [site]] = [stand.of(PAY), stand.of(SITE)];
    expect(pay?.deeds?.tasks?.open).toMatchObject([{ text: 'Сверить' }]);
    expect(site?.deeds?.outside?.tasks).toEqual({ done: 0, open: 1 });
  });

  it('промежуток не кончился — не собираем; конец в него не входит', async () => {
    stand.work('а', PAY, DAWN);
    stand.work('б', PAY, END);
    expect(await collect(END - 1)).toEqual({ processed: 0, failed: 0 });
    await collect();
    expect(ids(stand.of(PAY)[0])).toEqual(uuids('а'));
  });

  it('записанное ровно в миг конца — уже следующего дня', async () => {
    stand.report('в пять утра', '2027-01-12', END, { goalId: PAY });
    await collect();
    expect(stand.repo.saved).toEqual([]);
    await collect(END + DAY);
    expect(stand.of(PAY).map(ids)).toEqual([uuids('в пять утра')]);
  });

  it('О59: закрытое молча и со стёртыми словами — записи; скрытая работа — нет', async () => {
    stand.task('Описать возврат', DAWN + 1);
    stand.task('Позвонить', DAWN + 2, { wordsErasedAt: DAWN + 3 });
    stand.works.push({
      ...{ workId: testUuid('скрыта'), projectId: SITE_DEAL, personId: VERA },
      ...{ endedAt: DAWN + 4, recordedAt: DAWN + 5, hiddenAt: DAWN + 6 },
    });
    await collect();
    expect(ids(stand.of(SITE)[0])).toEqual(
      uuids('Описать возврат', 'Позвонить'),
    );
    expect(stand.of(SITE)[0]?.deeds?.outside).toEqual({
      ...{ count: 2, tasks: { done: 2, open: 0 } },
    });
  });

  it('О58: отчёт за вчера, записанный после полуночи, — во вчерашнем итоге', async () => {
    // 00:05 12 января по Asia/Oral.
    const late = END - 5 * HOUR + 5 * 60_000;
    const about = { goalId: PAY };
    stand.report('за вчера', '2027-01-11', late, about);
    // Записан раньше своего дня — относится к его началу, к полуночи.
    stand.report('наперёд', '2027-01-13', DAWN + HOUR, about);
    await collect();
    expect(ids(stand.of(PAY)[0])).toEqual(uuids('за вчера'));
    await collect(END + DAY);
    expect(ids(stand.of(PAY)[1])).toEqual(uuids('наперёд'));
  });

  it('цель передали — прежний отчёт остаётся за полисом, где записан', async () => {
    const gone = testUuid('gone');
    stand.report('о ней', '2027-01-11', DAWN + HOUR, { goalId: gone });
    await collect();
    expect(ids(stand.of(SITE)[0])).toEqual(uuids('о ней'));
    expect(stand.of(gone)).toEqual([]);
  });

  it('О62: внешняя цель стала полисом — вложенная входит в него', async () => {
    const own = testUuid('own');
    stand.polises.push({
      ...{ polisId: own, name: 'Прежде цель', kind: 'project' },
      parentId: COMPANY,
    });
    const at = stand.deals.findIndex(({ projectId }) => projectId === PAY);
    const [outer] = stand.deals.splice(at, 1);
    if (!outer) throw new Error('цель есть');
    stand.deals.push({ ...outer, polisId: own, ownPolisId: own });
    stand.work('возврат', REFUND, DAWN + HOUR);
    await collect();
    expect(ids(stand.of(own)[0])).toEqual(uuids('возврат'));
    expect(stand.of(SITE)).toEqual([]);
  });

  it('вложенная компания собирает свои; в итог внешней они не идут', async () => {
    const goal = testUuid('goal');
    stand.deals.push({
      ...{ projectId: goal, name: 'Урок', polisId: NESTED },
    });
    stand.work('урок', goal, DAWN + HOUR);
    await collect();
    expect(ids(stand.of(NESTED)[0])).toEqual(uuids('урок'));
    expect(stand.of(COMPANY)).toEqual([]);
  });
});

describe('CollectDaySummariesJob — когда собирать', () => {
  it('О48: первый запуск прошлого не собирает; первый итог — в следующий час', async () => {
    stand = new DaySummaryJobStand();
    stand.work('давно', PAY, DAWN - HOUR);
    stand.work('сегодня', PAY, DAWN + HOUR);
    await collect(DAWN + 2 * HOUR);
    expect([stand.repo.saved.length, stand.upTo()]).toEqual([0, DAWN]);
    await collect();
    expect(ids(stand.of(COMPANY)[0])).toEqual(uuids('сегодня'));
  });

  it('О48: простой в пять дней — собраны последние три, день за днём', async () => {
    for (let day = 0; day < 5; day++) {
      stand.work(`день ${day}`, PAY, DAWN + day * DAY + HOUR);
    }
    await collect(DAWN + 5 * DAY + HOUR);
    expect(stand.of(PAY).map(({ day }) => day)).toEqual([
      ...['2027-01-13', '2027-01-14', '2027-01-15'],
    ]);
    expect(stand.upTo()).toBe(DAWN + 5 * DAY);
  });

  it('полис стал компанией — собирает с того мига, где кончил прежний итог', async () => {
    const at = stand.polises.findIndex(({ polisId }) => polisId === SITE);
    stand.work('а', PAY, DAWN + HOUR);
    await collect();
    stand.polises[at] = { polisId: SITE, name: 'Сайт', kind: 'company' };
    stand.work('б', PAY, END + HOUR);
    await collect(END + DAY);
    expect(stand.of(PAY).map(ids)).toEqual([uuids('а'), uuids('б')]);
    expect(stand.upTo(SITE)).toBe(END + DAY);
  });

  it('О55: час сменили, пока день не собран, — этот день по прежнему, дальше — по новому', async () => {
    stand.work('а', PAY, DAWN + HOUR);
    stand.work('б', PAY, DAWN + 2 * HOUR);
    const fix = stand.breakSaves();
    await collect();
    stand.setHour(19, END + 1);
    fix();
    stand.work('в', PAY, END + HOUR);
    await collect(END + HOUR);
    expect(stand.of(PAY).map(({ to }) => to)).toEqual([END]);
    // 19:00 — через 14 часов после 5:00.
    await collect(END + 14 * HOUR);
    const [first, second] = stand.of(PAY);
    expect([first?.to, second?.from, second?.to]).toEqual([
      ...[END, END, END + 14 * HOUR],
    ]);
    expect([ids(first), ids(second)]).toEqual([uuids('а', 'б'), uuids('в')]);
  });

  it('О55: час сменили, пока собирали, — и час, и собранное на месте', async () => {
    stand.work('а', PAY, DAWN + HOUR);
    stand.work('б', PAY, DAWN + 2 * HOUR);
    stand.whileReading(async () => stand.setHour(19, END));
    expect((await collect()).failed).toBe(0);
    expect(stand.upTo()).toBe(END);
    expect(stand.dayRepo.restored(COMPANY)?.named?.hour).toBe(19);
  });
});

describe('CollectDaySummariesJob — сбои', () => {
  beforeEach(() => {
    stand.work('чек', PAY, DAWN + HOUR, 'Нет ключей');
    stand.work('карта', PAY, DAWN + 2 * HOUR);
    stand.work('возврат', REFUND, DAWN + 3 * HOUR);
  });

  it('О46: записались не все — день ждёт; готовое то же, остальное дособрано', async () => {
    const fix = stand.breakSaves(PAY, SITE, COMPANY);
    expect((await collect()).failed).toBe(3);
    const before = [...stand.repo.saved];
    expect(before.map(({ goalId }) => goalId)).toEqual([REFUND]);
    expect([stand.upTo(), stand.notices()]).toEqual([DAWN, []]);
    expect(JSON.stringify(stand.ctx.logs)).not.toMatch(/Сделали|Нет ключей/);

    // Начатое не начинаем заново, записанное не пишем второй раз.
    expect(await collect(END + HOUR)).toEqual({ processed: 0, failed: 3 });
    fix();
    expect((await collect(END + 9 * HOUR)).failed).toBe(0);
    expect(stand.of(REFUND)).toEqual(before);
    expect(stand.repo.saved).toHaveLength(4);
    expect(stand.upTo()).toBe(END);
  });

  it('начала прежняя версия — её итоги как есть, прочее из дел, день закрыт, весть есть', async () => {
    const told = {
      goalId: REFUND,
      made: 'record',
      entered: ['возврат'],
    } as const;
    const refund = stand.past('Сделали возврат', told);
    const pay = stand.past('Сверили и вернули', { goalId: PAY });
    await collect();
    for (const old of [refund, pay]) {
      const kept = stand.repo.restored(old.uuid)?.snapshot();
      expect(kept).toEqual(old.snapshot());
    }
    expect(stand.repo.saved).toHaveLength(2);
    const [[site], [company]] = [stand.of(SITE), stand.of(COMPANY)];
    const row = { goalId: PAY, count: 3 };
    expect(site).toMatchObject({ made: 'deeds', deeds: { goals: [row] } });
    expect(company).toMatchObject({
      ...{ made: 'deeds', deeds: { projects: [{ polisId: SITE }] } },
    });
    expect(ids(company)).toEqual(uuids('чек', 'карта', 'возврат'));
    expect(stand.upTo()).toBe(END);
    expect(stand.notices()).toMatchObject([{ summaryId: company?.uuid }]);
  });

  it('О47: два процесса разом — у каждого места один итог', async () => {
    const both = await Promise.all([stand.run(END), stand.run(END)]);
    for (const res of both) expectOk(res);
    expect(stand.repo.saved).toHaveLength(4);
    expect(new Set(stand.repo.saved.map(({ uuid }) => uuid)).size).toBe(4);
    expect(stand.upTo()).toBe(END);
  });

  it('О47: итоги записал второй процесс, наши не прошли — день закрыт этим же прогоном', async () => {
    const save = stand.repo.save.bind(stand.repo);
    stand.repo.save = async (summary) => {
      await save(summary);
      throw new Error('такой уже есть');
    };
    await collect();
    expect([stand.repo.saved.length, stand.upTo()]).toEqual([4, END]);
    expect(stand.notices()).toHaveLength(1);
  });

  it('О47: день закрыл и следующий начал второй процесс — следующий собран, а не пропущен', async () => {
    stand.work('назавтра', PAY, END + HOUR);
    const now = END + DAY;
    stand.whileReading(async () => {
      const day = stand.dayRepo.restoredOrThrow(COMPANY);
      expectOk(day.finish(now));
      expectOk(day.begin(day.window(now), now));
      await stand.dayRepo.save(day);
    });
    await collect(now);
    expect(stand.of(PAY).map(ids)).toEqual([
      ...[uuids('чек', 'карта', 'возврат'), uuids('назавтра')],
    ]);
    expect(stand.upTo()).toBe(now);
  });

  it('день не закрылся — прогон кончен, вести нет; закрыл следующий, итоги те же', async () => {
    const save = stand.dayRepo.save.bind(stand.dayRepo);
    stand.dayRepo.save = async (day) => {
      if (!day.isStarted) throw new Error('нет места');
      await save(day);
    };
    expect((await collect()).failed).toBe(2);
    expect([stand.upTo(), stand.notices()]).toEqual([DAWN, []]);
    const before = [...stand.repo.saved];
    stand.dayRepo.save = save;
    await collect(END + HOUR);
    expect([stand.upTo(), stand.repo.saved]).toEqual([END, before]);
    expect(stand.notices()).toHaveLength(1);
  });

  const down = () => CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'x' });
  it.each<[string, () => unknown]>([
    ['полисы', () => stand.polis.answer(ListPolisesUcDef, down)],
    ['дела', () => stand.projects.answer(ListDealsUcDef, down)],
    ['ход дел', () => stand.projects.answer(ListDealStepsUcDef, down)],
    ['задачи дел', () => stand.projects.answer(ListDealTasksUcDef, down)],
    ['сделанные задачи', () => stand.projects.answer(ListDoneTasksUcDef, down)],
    ['работу', () => stand.labor.answer(ListDoneWorkUcDef, down)],
  ])(
    'сосед не отдал %s — прогон не удался, день не закрыт и ничего не записано',
    async (_, refuse) => {
      refuse();
      expectErr(await stand.run(END), 'SERVER_INTERNAL');
      expect(JSON.stringify(stand.ctx.logs)).toContain(
        'не прочесть: SERVICE_UNAVAILABLE',
      );
      expect([stand.repo.saved.length, stand.upTo()]).toEqual([0, DAWN]);
    },
  );
});

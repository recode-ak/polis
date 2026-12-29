// Запускает run.sh: каталог с кодом тегов и сами теги, последний — тот, что пишет данные и стоит при откате.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testUuid } from 'dmg-core/testing';
import { person } from 'open-users/connect';
import * as nowClient from './consumer.fixture';
import * as nowService from './live-service.fixture';

type Kit = typeof nowClient & typeof nowService;
type Res = { ok: boolean; value?: unknown; error?: { code: string } };
type App = ReturnType<typeof nowClient.consumer>;

const [out = '', ...tags] = Bun.argv.slice(2);
const kits = new Map<string, Kit>();
for (const tag of tags)
  kits.set(tag, {
    ...(await import(`${out}/${tag}/connect/src/consumer.fixture.ts`)),
    ...(await import(`${out}/${tag}/connect/src/live-service.fixture.ts`)),
  });
const before = [...kits.values()].at(-1) as Kit;
const now: Kit = { ...nowClient, ...nowService };

const [ANNA, VERA] = [testUuid(1), testUuid(2)];
const people = [
  person({ uuid: ANNA, name: 'Анна', telegramId: 1 }),
  person({ uuid: VERA, name: 'Вера', telegramId: 2 }),
];
const [FLOW, GOAL, SCHOOL] = [
  testUuid('flow'),
  testUuid('goal'),
  'open-school',
];
const HOUR = 3_600_000;
/** Полдень понедельника 11 января 2027 по Asia/Oral. */
const NOON = Date.UTC(2027, 0, 11, 7);
const noonOf = (day: number) => NOON + (day - 11) * 24 * HOUR;
const dir = mkdtempSync(join(tmpdir(), 'polis-week-clients-'));
let failed = 0;
const check = (what: string, isRight: boolean) => {
  console.log(`  ${isRight ? 'да ' : 'НЕТ'} ${what}`);
  if (!isRight) failed += 1;
};
const send = async (app: App, path: string, input: object) => {
  const [module = '', uc = ''] = path.split('.');
  return (await app.alone(module, uc, input)) as Res;
};
const call = async <T>(app: App, path: string, input: object) => {
  const res = await send(app, path, input);
  if (!res.ok) throw new Error(`${path}: ${JSON.stringify(res.error)}`);
  return res.value as T;
};
const span = { from: '2027-01-01', to: '2027-02-10' };
type Entries = { entries: { id: string }[] };
type Summaries = { summaries: { day: string; made: string }[] };
type Weeks = {
  weeks: {
    to: string;
    pending?: true;
    reports: { made: string; words?: { text: string } }[];
  }[];
};
const entries = (app: App) =>
  call<Entries>(app, 'reports.listReports', {
    ...{ ...span, polisId: FLOW, timeZone: 'Asia/Oral' },
  });
const summaries = (app: App) =>
  call<Summaries>(app, 'reports.listDaySummaries', { ...span, polisId: FLOW });
const weeks = (app: App) =>
  call<Weeks>(app, 'reports.listWeeks', { ...span, polisId: FLOW });
const dayOf = (day: number) => `2027-01-${day}`;
const told = (id: string, day: number) => ({
  ...{ reportId: testUuid(id), polisId: FLOW, day: dayOf(day) },
  text: `Разобрали макеты, ${id}`,
});
const on = async (
  kit: Kit,
  at: number,
  work: (service: InstanceType<Kit['LiveService']>) => Promise<void>,
) => {
  const service = new kit.LiveService(dir, { people });
  try {
    service.setNow(at);
    await work(service);
  } finally {
    await service.down();
  }
};
/** Что делает прежнее приложение с отчётами за день. */
const live = async (app: App, tag: string, day: number) => {
  const report = told(`${tag}-${day}`, day);
  await call(app, 'reports.recordAppReport', { ...report, minutes: 45 });
  const again = await call<{ recorded: boolean }>(
    ...([app, 'reports.recordAppReport', { ...report, minutes: 45 }] as const),
  );
  const person = {
    goalId: GOAL,
    personId: VERA,
    reportId: testUuid(`${tag}-p-${day}`),
  };
  await call(app, 'reports.recordAppReport', { ...report, ...person });
  const { reportId } = report;
  const revised = { reportId, text: `${report.text}, исправлено` };
  await call(app, 'reports.reviseReport', revised);
  const { entries: found } = await entries(app);
  const own = await call<Entries>(app, 'reports.listPersonReports', {
    ...{ ...span, personId: VERA, timeZone: 'Asia/Oral' },
  });
  await call(app, 'reports.eraseReport', { reportId: person.reportId });
  await call(app, 'reports.getSummaryTime', { polisId: FLOW });
  return (
    !again.recorded &&
    found.some(({ id }) => id === reportId) &&
    own.entries.some(({ id }) => id === person.reportId)
  );
};

try {
  console.log('данные пишет v0.25.1');
  await on(before, NOON, async (service) => {
    const made = (await service.act(ANNA, 'registerPolis', {
      ...{ name: 'Школа', leaderId: ANNA, basis: 'Проба' },
    })) as { polisId: string };
    const flow = { parentId: made.polisId, kind: 'project', polisId: FLOW };
    const more = { name: 'Поток', ownerApp: SCHOOL, leaderId: ANNA };
    await service.act(ANNA, 'foundPolis', { ...flow, ...more, basis: 'Проба' });
    const member = { polisId: FLOW, personId: VERA, voice: false };
    await service.act(ANNA, 'acceptMember', { ...member, basis: 'Проба' });
    const goal = { projectId: GOAL, polisId: FLOW, name: 'Диплом' };
    const plan = { ...goal, result: 'Защищён', managerId: ANNA };
    await service.act(ANNA, 'createProject', plan, 'projects');
    await service.collectDays();
    const app = before.consumer({ url: service.url, app: SCHOOL });
    check('отчёт за день', await live(app, 'before', 11));
  });
  await on(before, noonOf(12), (service) => service.collectDays());

  for (const [at, [tag, kit]] of [...kits].entries()) {
    const day = 12 + at;
    console.log(`клиент ${tag}, сервис новый, ${dayOf(day)}`);
    await on(now, noonOf(day), async (service) => {
      const app = kit.consumer({ url: service.url, app: SCHOOL }) as App;
      check(
        'записал, повторил, исправил, стёр, прочёл',
        await live(app, tag, day),
      );
      service.setNow(noonOf(day + 1));
      await service.collectDays();
      const last = (await summaries(app)).summaries.find(
        (one) => one.day === dayOf(day),
      );
      check(`итог дня: ${last?.made}`, last !== undefined);
      const gone = await send(app, 'reports.listWeeks', {
        ...span,
        polisId: FLOW,
      });
      check(`listWeeks прежнему тегу: ${gone.error?.code}`, !gone.ok);
    });
  }

  console.log('новый клиент, новый сервис: неделя 11–17 января');
  await on(now, noonOf(18), async (service) => {
    await service.collectDays();
    const app = now.consumer({ url: service.url, app: SCHOOL });
    const week = (await weeks(app)).weeks.find(({ to }) => to === dayOf(17));
    const story = week?.reports[0];
    const lines = story?.words?.text.split('\n').length;
    check(
      `собрана: ${story?.made}, строк ${lines}`,
      story?.made === 'list' && !week?.pending,
    );
    // Последний день — не позже завтрашнего; к неделе 18–24 отчёт отнесут по нему.
    const about = { polisId: FLOW, from: dayOf(18), to: dayOf(19) };
    const sent = { reportId: testUuid('week'), ...about, text: 'Своя неделя' };
    const [one, two] = [
      await call<{ recorded: boolean }>(app, 'reports.recordAppWeek', sent),
      await call<{ recorded: boolean }>(app, 'reports.recordAppWeek', sent),
    ].map(({ recorded }) => recorded);
    check(
      `присланная неделя: ${one}, повтор: ${two}`,
      one === true && two === false,
    );
  });

  console.log('откат: сервис v0.25.1 на тех же данных');
  await on(before, noonOf(19), async (service) => {
    await service.collectDays();
    const app = before.consumer({ url: service.url, app: SCHOOL }) as App;
    check('день пишется и читается', await live(app, 'back', 19));
    const { summaries: all } = await summaries(app);
    check(`итогов дня: ${all.length}`, all.length >= kits.size);
    const fresh = now.consumer({ url: service.url, app: SCHOOL });
    const noWeek = await send(fresh, 'reports.listWeeks', {
      ...span,
      polisId: FLOW,
    });
    check(
      `новый тег, listWeeks: ${noWeek.error?.code}`,
      noWeek.error?.code === 'OPERATION_NOT_FOUND',
    );
    const inside = {
      ...span,
      polisId: FLOW,
      timeZone: 'Asia/Oral',
      inside: true,
    };
    const noInside = await send(fresh, 'reports.listReports', inside);
    check(
      `новый тег, inside: ${noInside.error?.code}`,
      noInside.error?.code === 'INPUT_VALIDATION',
    );
    check('новый тег, день — как прежде', await live(fresh, 'fresh', 19));
    service.setNow(noonOf(20));
    await service.collectDays();
  });

  console.log('снова новый сервис');
  await on(now, noonOf(25), async (service) => {
    await service.collectDays();
    const app = now.consumer({ url: service.url, app: SCHOOL });
    const { weeks: all } = await weeks(app);
    const made = (day: number) =>
      all
        .find(({ to }) => to === dayOf(day))
        ?.reports.map((one) => one.made)
        .join();
    check(
      `17-е: ${made(17)}, 24-е: ${made(24)}`,
      made(17) === 'list' && made(24) === 'app',
    );
  });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? `не сошлось: ${failed}` : 'всё сошлось');
process.exitCode = failed > 0 ? 1 : 0;

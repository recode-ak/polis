// Стенд комитета: пробные компании и проекты, ответы polis — настоящие.
// Запуск из корня: bun work/works/2026-12-26-both-sides/stand.ts <каталог ответов>
// Данные — во временном каталоге; живых и `data/` не касается.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Caller, GuestCaller, UserCaller } from 'dmg-core';
import {
  AwaitingBus,
  MemoryLogger,
  testTrace,
  testUuid,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { App } from '../../../runners/assembly/src/app';

const out = process.argv[2];
if (!out) throw new Error('Назови каталог ответов');
mkdirSync(out, { recursive: true });
const dataDir = mkdtempSync(join(tmpdir(), 'both-sides-'));

const names = {
  sergey: 'Сергей',
  asel: 'Асель',
  oleg: 'Олег',
  nurlan: 'Нурлан',
  polina: 'Полина',
  vera: 'Вера',
} as const;
type Who = keyof typeof names;
const id = Object.fromEntries(
  Object.keys(names).map((key) => [key, testUuid(key)]),
) as Record<Who, string>;
const people = Object.entries(names).map(([key, name], i) =>
  person({ uuid: testUuid(key), name, telegramId: 1001 + i }),
);

/** Что модель пересказала бы по сессии; ключ стоит в реплике. */
const told: Record<string, object> = {
  замысел: {
    topic: 'Замысел',
    phrase: 'Описали, что строим, для кого и по каким правилам',
  },
  приёмка: {
    topic: 'Приёмка стадий',
    phrase: 'Стадию можно принять со слов заказчика или проверив самим',
    details:
      'Спорили, нужен ли заказчику свой вход. Решили, что пока его слова записывает организатор.',
  },
  карта: {
    topic: 'Карта приёма',
    phrase: 'Врач видит свои приёмы на неделю',
    blocker: 'Клиника не прислала список врачей',
  },
};
const model = Bun.serve({
  hostname: '127.0.0.1',
  port: 0,
  fetch: async (request) => {
    const text = await request.text();
    const key = Object.keys(told).find((word) => text.includes(`#${word}`));
    const content = JSON.stringify(key ? told[key] : {});
    return Response.json({ choices: [{ message: { content } }] });
  },
});

let now = 0;
const app = new App(
  {
    ...{ mode: 'test', dataDir, users: { people } },
    model: { url: `http://127.0.0.1:${model.port}`, name: 'm', key: 'k' },
  },
  { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => now },
);
/** Местное время Уральска, UTC+5. */
const on = (day: string, time = '10:00') => {
  now = Date.parse(`${day}T${time}:00+05:00`);
};
const send = (path: string, input: object, caller: Caller) => {
  const [module = '', uc = ''] = path.split('.');
  return app.dispatchByName(module, { uc, input }, caller, testTrace());
};
const as = (who: Who) => new UserCaller({ uuid: id[who] });
const act = async (who: Who, path: string, input: object) => {
  const res = await send(path, input, as(who));
  if (!res.ok) throw new Error(`${path}: ${JSON.stringify(res)}`);
  return res.value as Record<string, string>;
};

/** Моменты — днём и часом, как их показало бы приложение; остальное как есть. */
const readable = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(readable);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, readable(item)]),
    );
  }
  if (typeof value === 'number' && value > 1_500_000_000_000) {
    const local = new Date(value + 5 * 3_600_000).toISOString();
    return `${local.slice(0, 10)} ${local.slice(11, 16)}`;
  }
  return value;
};
const save = async (
  name: string,
  path: string,
  input: object,
  who?: Who,
): Promise<void> => {
  const res = await send(path, input, who ? as(who) : new GuestCaller());
  const head = `// ${path} ${JSON.stringify(input)} — ${who ? names[who] : 'гость'}`;
  const value = readable(res.ok ? res.value : res) as object;
  // Поле ответа — с новой строки, элемент списка — тоже: читать легче.
  const list = (items: readonly unknown[]) =>
    `[\n${items.map((item) => `  ${JSON.stringify(item)}`).join(',\n')}\n]`;
  const body = Array.isArray(value)
    ? list(value)
    : Object.entries(value)
        .map(([key, item]) =>
          Array.isArray(item) && item.length > 0
            ? `${key}: ${list(item)}`
            : `${key}: ${JSON.stringify(item)}`,
        )
        .join('\n');
  writeFileSync(join(out, `${name}.txt`), `${head}\n${body}\n`);
};

/** Час работы с агентом: сессия принята, затихла и записана в «Труд». */
const labor = async (who: Who, project: string, key: string) => {
  const start = now;
  const session = `s-${Object.keys(told).indexOf(key)}`;
  const line = (minutes: number, fields: object) =>
    `${JSON.stringify({
      ...{ uuid: `${key}-${minutes}`, cwd: `/w/${key}` },
      timestamp: new Date(start + minutes * 60_000).toISOString(),
      ...fields,
    })}\n`;
  const human = { type: 'user', origin: { kind: 'human' } };
  const edit = {
    type: 'tool_use',
    name: 'Edit',
    input: { file_path: `/w/${key}/a.ts` },
  };
  const text = [
    line(0, { ...human, message: { content: `сделай #${key}` } }),
    line(25, { type: 'assistant', message: { content: [edit] } }),
    line(30, { ...human, message: { content: 'хорошо, дальше' } }),
    line(50, { type: 'assistant', message: { content: [edit] } }),
    line(52, { ...human, message: { content: 'спасибо' } }),
  ].join('');
  now = start + 60 * 60_000;
  await act(who, 'artifacts.acceptSessionPart', {
    ...{ agent: 'claude-code', session, file: `${session}.jsonl`, from: 0 },
    ...{ text, projects: [{ dir: `/w/${key}`, project }] },
  });
  now = start + 3 * 60 * 60_000;
  await app.runJobs();
};

// ——— Компания u7-dev
on('2026-09-01');
const { polisId: u7 = '' } = await act('sergey', 'polis.registerPolis', {
  name: 'u7-dev',
  description: 'Делаем приложения для города и живём как полис',
  leaderId: id.sergey,
  organizerIds: [id.asel],
  basis: 'открываем компанию разработки в Уральске',
});
await act('sergey', 'polis.setVoicePath', {
  polisId: u7,
  text: 'Сделать стадию проекта, которую приняли.',
});
const accept = (who: Who, personId: string, voice: boolean, basis: string) =>
  act(who, 'polis.acceptMember', { polisId: u7, personId, voice, basis });
on('2026-09-03');
await accept('sergey', id.oleg, true, 'ведёт проекты с заказчиками');
await accept('sergey', id.nurlan, false, 'пишет код');
await accept('sergey', id.polina, false, 'ок');
await accept('sergey', id.vera, true, 'дизайн');

// ——— gis-expert и школа внутри
on('2026-09-10');
const { polisId: gis = '' } = await act('asel', 'polis.registerPolis', {
  name: 'gis-expert',
  leaderId: id.asel,
  basis: 'платформы для школ и сообществ',
});

// ——— Проект open-polis: заведён в u7-dev
on('2026-09-15');
const { projectId: polis = '' } = await act('asel', 'projects.createProject', {
  ...{ polisId: u7, name: 'open-polis', managerId: id.asel },
  result: 'Компания живёт по принципам полиса, и это видно всем',
});
for (const [name, result, check] of [
  ['Замысел', 'Описано, что строим и для кого', 'Прочитать описание'],
  ['Компании и проекты', 'Компанию и её проекты можно завести', 'Завести свою'],
  ['Труд', 'Сделанное за неделю видно без отчётов', 'Открыть сводку недели'],
]) {
  await act('asel', 'projects.addStage', {
    ...{ projectId: polis, name, result, check },
  });
}
const step = (
  who: Who,
  uc: string,
  projectId: string,
  stage: number,
  rest: object = {},
) => act(who, `projects.${uc}`, { projectId, stage, ...rest });
on('2026-09-16');
await step('asel', 'startStage', polis, 1);
await labor('asel', 'u7-dev/open-polis', 'замысел');
on('2026-09-25');
await step('asel', 'submitStage', polis, 1, {
  ready: 'Описание готово',
  where: 'docs/index.md',
});
await step('sergey', 'acceptStage', polis, 1, {
  words: 'Прочитал, понятно',
  basis: 'own',
});
on('2026-09-28');
await step('asel', 'startStage', polis, 2);
await step('asel', 'moveStageDue', polis, 2, { due: '2026-11-01' });
await labor('asel', 'u7-dev/open-polis', 'приёмка');
on('2026-10-30');
await step('asel', 'moveStageDue', polis, 2, {
  due: '2026-12-01',
  reason: 'Добавили приёмку со слов заказчика',
});

// ——— Проект клиники: возврат, перенос, деление, смена ведущего
on('2026-10-01');
const { projectId: clinic = '' } = await act(
  'sergey',
  'projects.createProject',
  {
    ...{ polisId: u7, name: 'Запись к врачу', managerId: id.nurlan },
    result: 'Пациент записывается без звонка',
    ...{ customer: 'частная клиника', due: '2026-12-15' },
  },
);
for (const [name, result, check, due] of [
  [
    'Карта приёма',
    'Врач видит приёмы на неделю',
    'Открыть неделю',
    '2026-10-25',
  ],
  [
    'Запись',
    'Пациент выбирает время сам',
    'Записаться с телефона',
    '2026-11-20',
  ],
  [
    'Напоминания',
    'Пациенту приходит напоминание',
    'Дождаться своего',
    '2026-12-10',
  ],
]) {
  await act('nurlan', 'projects.addStage', {
    ...{ projectId: clinic, name, result, check, due },
  });
}
await step('nurlan', 'startStage', clinic, 1);
await labor('nurlan', 'u7-dev/Запись к врачу', 'карта');
on('2026-10-24');
const map = { ready: 'Неделя открывается', where: 'проба у администратора' };
await step('nurlan', 'submitStage', clinic, 1, map);
on('2026-10-27');
await step('sergey', 'returnStage', clinic, 1, {
  words: 'Не видно, кто из врачей в отпуске',
});
on('2026-11-05');
await step('nurlan', 'submitStage', clinic, 1, {
  ...map,
  ready: 'Неделя открывается, отпуска видны',
});
await step('sergey', 'acceptStage', clinic, 1, {
  words: 'Администратор посмотрела, всё понятно',
  basis: 'customer',
});
on('2026-11-06');
await step('nurlan', 'splitStage', clinic, 2, {
  parts: [
    {
      name: 'Выбор времени',
      result: 'Видно свободное время',
      check: 'Открыть',
    },
    {
      name: 'Отмена записи',
      result: 'Запись можно отменить',
      check: 'Отменить',
    },
  ],
  reason: 'Слишком большая',
});
on('2026-11-18');
await act('sergey', 'projects.assignManager', {
  ...{ projectId: clinic, managerId: id.vera, reason: 'Так решили' },
});
await act('sergey', 'projects.changeProject', {
  ...{ projectId: clinic, due: '2027-02-15', reason: 'Не успеваем' },
});

// ——— Остановленный проект
on('2026-10-05');
const { projectId: cafe = '' } = await act('sergey', 'projects.createProject', {
  ...{ polisId: u7, name: 'Бот для кафе', managerId: id.sergey },
  ...{ result: 'Гость заказывает столик', customer: 'кафе на набережной' },
});
on('2026-11-02');
await act('sergey', 'projects.stopProject', {
  ...{ projectId: cafe, reason: 'Заказчик передумал' },
});

// ——— Люди u7-dev: голос, смена руководителя, исключение, исправление
on('2026-11-07');
await act('sergey', 'polis.grantVoice', {
  ...{ polisId: u7, personId: id.nurlan },
  basis: 'сделал «Карту приёма», её приняли',
});
on('2026-11-09');
await act('sergey', 'polis.addOrganizer', {
  ...{ polisId: u7, personId: id.oleg, basis: 'помогает вести компанию' },
});
on('2026-11-15');
await act('oleg', 'polis.changeLeader', {
  ...{ polisId: u7, personId: id.oleg },
  basis:
    'Сергей просил заменить его до весны: уезжает.\nРешили на общем разговоре, были все пятеро.',
});
on('2026-11-20');
await act('oleg', 'polis.excludeMember', {
  ...{ polisId: u7, personId: id.polina, basis: 'не подошла' },
});
on('2026-11-22');
await act('oleg', 'polis.revokeVoice', {
  ...{ polisId: u7, personId: id.nurlan, basis: 'сорвал сроки' },
});

// ——— Передача и школа: слова причины — как в живой записи
on('2026-12-26', '16:30');
const { polisId: school = '' } = await act('asel', 'polis.foundPolis', {
  ...{ parentId: gis, kind: 'project', name: 'U7 School' },
  ...{ leaderId: id.asel, ownerApp: 'open-school' },
  basis: 'школа растёт внутри gis-expert',
});
await act('asel', 'projects.transferProject', {
  ...{ projectId: polis, polisId: gis },
  reason: 'open-polis делает gis-expert, а записан был за u7-dev',
});

on('2026-12-26', '18:00');
await save('01-listPolises', 'polis.listPolises', {});
await save('02-getPolis-u7', 'polis.getPolis', { polisId: u7 });
await save('03-getPolis-gis', 'polis.getPolis', { polisId: gis, nested: true });
await save('04-history-u7', 'history.getHistory', { objectId: u7 });
await save('05-history-gis', 'history.getHistory', { objectId: gis });
await save('06-history-school', 'history.getHistory', { objectId: school });
await save('07-listProjects-u7', 'projects.listProjects', { polisId: u7 });
await save('08-listProjects-gis', 'projects.listProjects', { polisId: gis });
await save('09-getProject-polis', 'projects.getProject', { projectId: polis });
await save('10-history-polis', 'history.getHistory', { objectId: polis });
await save('11-getProject-clinic', 'projects.getProject', {
  projectId: clinic,
});
await save('12-history-clinic', 'history.getHistory', { objectId: clinic });
await save('13-getProject-cafe', 'projects.getProject', { projectId: cafe });
await save('14-work-polis', 'labor.getProjectWork', { projectId: polis });
await save('15-work-clinic', 'labor.getProjectWork', { projectId: clinic });
await save('16-listWork-clinic', 'labor.listWork', { projectId: clinic });
await save('17-listApps', 'apps.listApps', {});

// ——— Отказы: их показывает людям бот компании
const no = (name: string, who: Who | undefined, path: string, input: object) =>
  save(`отказ-${name}`, path, input, who);
const inU7 = { polisId: u7, basis: 'проба' };
const due = { projectId: clinic, stage: 4, due: '2027-03-01' };
await no('01-гость', undefined, 'polis.renamePolis', {
  polisId: u7,
  name: 'x',
});
await no('02-не-организатор', 'vera', 'polis.grantVoice', {
  ...{ ...inU7, personId: id.nurlan },
});
await no('03-руководитель-под-защитой', 'sergey', 'polis.revokeVoice', {
  ...{ ...inU7, personId: id.oleg },
});
await no('04-организатор-без-голоса', 'oleg', 'polis.addOrganizer', {
  ...{ ...inU7, personId: id.nurlan },
});
await no('05-руководителем-не-организатора', 'oleg', 'polis.changeLeader', {
  ...{ ...inU7, personId: id.vera },
});
await no('06-срок-без-причины', 'vera', 'projects.moveStageDue', {
  ...{ projectId: clinic, stage: 3, due: '2027-03-01' },
});
await no('07-принять-несданную', 'oleg', 'projects.acceptStage', {
  ...{ projectId: clinic, stage: 4, words: 'Да', basis: 'own' },
});
await no('08-передать-чужому', 'oleg', 'projects.transferProject', {
  ...{ projectId: clinic, polisId: gis, reason: 'проба' },
});
await no('09-чужие-слова', 'vera', 'projects.correctWords', {
  ...{ projectId: clinic, record: 2, field: 'reason', text: 'проба' },
});
await no('10-прежний-ведущий', 'nurlan', 'projects.moveStageDue', {
  ...{ ...due, reason: 'проба' },
});
await no('11-руководитель-выходит', 'oleg', 'polis.leavePolis', {
  polisId: u7,
});
await no('12-править-закрытый', 'oleg', 'projects.changeProject', {
  ...{ projectId: cafe, name: 'Бот' },
});

await model.stop(true);
console.log(`Ответы — ${out}, данные — ${dataDir}`);

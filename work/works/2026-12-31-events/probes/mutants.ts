/**
 * Проба ревью фазы 1, дополнена в фазе 2 (имена с «Ф2»): поломки, которых `dmg-core mutate` не порождает, —
 * снятый предел длины, нестрогий вход, другой порядок отказов. Каждая должна
 * уронить тест или хотя бы `docs:gen:check`. Работает в своей временной копии, рабочее дерево не трогает.
 *
 *   nice bun work/works/2026-12-31-events/probes/mutants.ts [часть имени]
 */
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '../../../..');
const D = 'platform/domain/src/activities/activity/';
const B = 'backend/activities/src/';
const [S, A] = [`${D}activity.state.ts`, `${D}activity.ar.ts`];
const [E, L, R] = [
  `${D}uc/edit-activity.uc.ts`,
  `${D}uc/list-activities.uc.ts`,
  `${B}infra/activity.sqlite-repo.ts`,
];
const TESTS = [
  'platform/domain/src/activities',
  'backend/activities',
  'connect/src/activities.test.ts',
  'connect/src/entries.test.ts',
  'runners/assembly/src/app.activities.test.ts',
];

/** Имя, файл, что заменить, на что. */
const MUTANTS: [string, string, string, string][] = [
  [
    'kind без предела',
    S,
    "  kind: line('Вид; какие",
    "  kind: TextFields.line('Вид; какие",
  ],
  ['title без предела', S, "title: line('Назв", "title: TextFields.line('Назв"],
  [
    'text без предела',
    S,
    'text: textOf(block)',
    'text: textOf(TextFields.block)',
  ],
  [
    'link без предела',
    S,
    'link: linkOf(line)',
    'link: linkOf(TextFields.line)',
  ],
  [
    'роль в people без предела',
    S,
    'as: roleOf(line) }',
    'as: roleOf(TextFields.line) }',
  ],
  [
    'as отметки без предела',
    S,
    'v.optional(roleOf(line))',
    'v.optional(roleOf(TextFields.line))',
  ],
  [
    'answer без предела',
    S,
    'v.optional(answerOf(line)),\n      v.desc',
    'v.optional(answerOf(TextFields.line)),\n      v.desc',
  ],
  [
    'reason без предела',
    S,
    'reason: reasonOf(block)',
    'reason: reasonOf(TextFields.block)',
  ],
  ['100 человек -> 101', S, 'PEOPLE_AT_ONCE = 100', 'PEOPLE_AT_ONCE = 101'],
  ['100 -> 99', S, 'PEOPLE_AT_ONCE = 100', 'PEOPLE_AT_ONCE = 99'],
  [
    'invite: свой people без предела 100',
    `${D}uc/invite-to-activity.uc.ts`,
    'people: PeopleInput,',
    "people: v.pipe(F.sensitive(v.array(v.strictObject({ personId: F.uuid('ч'), as: ActivityFields.role }))), v.check((p) => new Set(p.map((e) => e.personId)).size === p.length)),",
  ],
  ['человек дважды', S, '.size === people.length', '.size <= people.length'],
  [
    'answer не с taken только',
    S,
    "state === 'done' || answer === undefined",
    "state !== 'taken' || answer === undefined",
  ],
  [
    'answer: проверки нет',
    S,
    "state === 'done' || answer === undefined",
    "true || state === 'done' || answer === undefined",
  ],
  [
    'mark: незнакомое поле',
    S,
    '  actionInput({\n    activityId: ActivityFields.activityId,\n    personId,',
    '  v.object({\n    activityId: ActivityFields.activityId,\n    personId,',
  ],
  [
    'open: незнакомое поле',
    S,
    'OpenActivityInput = actionInput',
    'OpenActivityInput = v.object',
  ],
  [
    'close: незнакомое поле',
    S,
    'CloseActivityInput = actionInput',
    'CloseActivityInput = v.object',
  ],
  [
    'invite: незнакомое поле',
    `${D}uc/invite-to-activity.uc.ts`,
    'input: actionInput(',
    'input: v.object(',
  ],
  [
    'get: незнакомое поле',
    `${D}uc/get-activity.uc.ts`,
    'input: actionInput(',
    'input: v.object(',
  ],
  [
    'метка: незнакомое поле',
    S,
    '  v.pipe(\n    v.strictObject({\n      code',
    '  v.pipe(\n    v.object({\n      code',
  ],
  [
    'человек: незнакомое поле',
    S,
    'v.array(v.strictObject({ personId, as',
    'v.array(v.object({ personId, as',
  ],
  [
    'about: незнакомое поле',
    S,
    'AboutVo = v.pipe(\n  v.strictObject',
    'AboutVo = v.pipe(\n  v.object',
  ],
  [
    'состояние: нестрогое',
    S,
    'ActivityState = v.strictObject',
    'ActivityState = v.object',
  ],
  [
    'исход: лишний',
    S,
    "['done', 'failed', 'cancelled']",
    "['done', 'failed', 'cancelled', 'x']",
  ],
  [
    'text не sensitive',
    S,
    "v.optional(F.sensitive(text('Описание')))",
    "v.optional(text('Описание'))",
  ],
  [
    'reason не sensitive',
    S,
    "v.optional(F.sensitive(text('Почему так кончилось')))",
    "v.optional(text('Почему так кончилось'))",
  ],
  [
    'answer не sensitive',
    S,
    "  F.sensitive(markOf(text, 'С каким",
    "  (markOf(text, 'С каким",
  ],
  [
    'personId не sensitive',
    S,
    "const personId = F.sensitive(F.uuid('человека'))",
    "const personId = (F.uuid('человека'))",
  ],
  [
    'people в state не sensitive',
    S,
    'F.sensitive(v.array(PersonVo))',
    '(v.array(PersonVo))',
  ],
  [
    'people во входе не sensitive',
    S,
    'F.sensitive(v.array(v.strictObject({ personId',
    '(v.array(v.strictObject({ personId',
  ],
  [
    'invited не sensitive',
    `${D}uc/invite-to-activity.uc.ts`,
    "F.sensitive(v.array(F.uuid('человека')))",
    "(v.array(F.uuid('человека')))",
  ],
  [
    'ROLE_NEEDED payload открыт',
    `${D}activity.errors.ts`,
    'personId: ActivityFields.personId',
    "personId: F.uuid('ч')",
  ],
  [
    'mark callers +user',
    `${D}uc/mark-activity.uc.ts`,
    "callers: ['system']",
    "callers: ['user', 'system']",
  ],
  [
    'close callers +user',
    `${D}uc/close-activity.uc.ts`,
    "callers: ['system']",
    "callers: ['user', 'system']",
  ],
  [
    'open callers +guest',
    `${D}uc/open-activity.uc.ts`,
    "callers: ['system']",
    "callers: ['guest', 'system']",
  ],
  [
    'get без guest',
    `${D}uc/get-activity.uc.ts`,
    "callers: ['guest', 'user', 'system']",
    "callers: ['user', 'system']",
  ],
  ['isStale: < → <=', A, 'at < each.at &&', 'at <= each.at &&'],
  [
    'isStale: done без ответа тоже',
    A,
    "(each.state === 'done' && each.answer)",
    "each.state === 'done'",
  ],
  ['isStale: только последняя', A, 'marks.some(\n', 'marks.slice(-1).some(\n'],
  ['reason закрытия теряется', A, '...(reason && { reason })', ''],
  ['openedBy теряется', A, '...(by && { openedBy: by }),', ''],
  [
    'будущее не режется',
    A,
    'Math.min(said.at ?? now.at, now.at)',
    'said.at ?? now.at',
  ],
  [
    'policy: app undefined',
    `${B}activity/uc/open-activity.uc.ts`,
    '(app !== undefined && app === place.ownerApp)',
    '(app === place.ownerApp)',
  ],
  [
    'ID_TAKEN после CLOSED',
    `${B}activity/uc/open-activity.uc.ts`,
    'if (known) {\n      if (place) return ActivityErrors.ID_TAKEN.err();',
    'if (place?.isClosed) return PolisErrors.CLOSED.err();\n    if (known) {\n      if (place) return ActivityErrors.ID_TAKEN.err();',
  ],
  [
    'полис: берём соседний',
    `${B}activity/uc/open-activity.uc.ts`,
    'ownPolisId ?? polis.polisId',
    'polis.polisId ?? ownPolisId',
  ],
  [
    'person не чистится',
    `${B}infra/activity.sqlite-repo.ts`,
    "db.query('DELETE FROM person WHERE activity = ?').run(uuid);",
    '',
  ],
  [
    'колонка taken — последняя',
    `${B}infra/activity.sqlite-repo.ts`,
    'marks.find(',
    'marks.findLast(',
  ],
  [
    'openData без activities',
    'runners/assembly/src/app.ts',
    'await this.activities.commit([() => {}], []);',
    '',
  ],
  [
    'NOT_FOUND после ACCESS_DENIED: права раньше — команда',
    `${B}activity/activity-access.ts`,
    'if (!activity) return ActivityErrors.NOT_FOUND.err({ activityId });',
    "if (!activity) return trace.channel?.name === 'open-school' ? ActivityErrors.NOT_FOUND.err({ activityId }) : CoreErrors.ACCESS_DENIED.err({ rule: 'x', denyMessage: 'x' });",
  ],
  [
    'колонка outcome пуста',
    `${B}infra/activity.sqlite-repo.ts`,
    'outcome: closed?.outcome ?? null',
    'outcome: null',
  ],
  [
    'TOO_MANY раньше ROLE_NEEDED',
    A,
    '      if (!as) return ActivityErrors.ROLE_NEEDED.err({ personId });\n      if (!this.hasRoomFor(1)) return ActivityErrors.TOO_MANY.err();',
    '      if (!this.hasRoomFor(1)) return ActivityErrors.TOO_MANY.err();\n      if (!as) return ActivityErrors.ROLE_NEEDED.err({ personId });',
  ],
  [
    'повтор: about не сверяется в isSame (kind)',
    A,
    'mine.about.kind === about.kind &&',
    '',
  ],
  [
    'dueAt пропадает из чтения',
    `${D}uc/get-activity.uc.ts`,
    '    dueAt: ActivityFields.dueAt,\n',
    '',
  ],
  [
    'invitedBy пропадает',
    A,
    '...(invited?.by && { invitedBy: invited.by }),',
    '',
  ],
  [
    'answer: узнаётся по label',
    A,
    'answer.code !== last.answer?.code',
    'answer.label !== last.answer?.label',
  ],
  [
    'дописанный ответ меняет by',
    A,
    'Object.assign(last, { at, answer });',
    'Object.assign(last, { at, answer, by: now.by });',
  ],
  [
    'text теряет переносы: line',
    S,
    'text: textOf(block)',
    'text: textOf(line)',
  ],
  ['reason: line', S, 'reason: reasonOf(block)', 'reason: reasonOf(line)'],
  [
    'подпись метки: предел только у кода',
    S,
    "label: text('Подпись",
    "label: TextFields.line('Подпись",
  ],
  [
    'код метки: предел только у подписи',
    S,
    "code: text('Код",
    "code: TextFields.line('Код",
  ],
  [
    'новое: колонка done — последняя',
    `${B}infra/activity.sqlite-repo.ts`,
    "first('done')]",
    "marks.findLast((each) => each.state === 'done')?.at ?? null]",
  ],
  [
    'новое: исход paused',
    S,
    "['done', 'failed', 'cancelled']",
    "['done', 'failed', 'cancelled', 'paused']",
  ],
  [
    `Ф2: title правки без предела`,
    S,
    `    v.optional(line('Название: его видят люди')),`,
    `    v.optional(TextFields.line('Название: его видят люди')),`,
  ],
  [
    `Ф2: text правки без предела`,
    S,
    `F.sensitive(block('Описание'))`,
    `F.sensitive(TextFields.block('Описание'))`,
  ],
  [
    `Ф2: text правки: line`,
    S,
    `F.sensitive(block('Описание'))`,
    `F.sensitive(line('Описание'))`,
  ],
  [
    `Ф2: text правки не sensitive`,
    S,
    `v.nullable(F.sensitive(block('Описание')))`,
    `v.nullable(block('Описание'))`,
  ],
  [
    `Ф2: title снимается`,
    S,
    `    v.optional(line('Название: его видят люди')),`,
    `    v.optional(v.nullable(line('Название: его видят люди'))),`,
  ],
  [
    `Ф2: edit: незнакомое поле`,
    S,
    `EditActivityInput = actionInput`,
    `EditActivityInput = v.object`,
  ],
  [
    `Ф2: edit callers +user`,
    E,
    `callers: ['system']`,
    `callers: ['user', 'system']`,
  ],
  [
    `Ф2: прежний день теряется`,
    A,
    `const before = { ...was, until,`,
    `const before = { ...was, dueAt: undefined, until,`,
  ],
  [
    `Ф2: кто правил теряется`,
    A,
    `const before = { ...was, until, ...(by && { by }) };`,
    `const before = { ...was, until };`,
  ],
  [
    `Ф2: прежние перезаписаны`,
    A,
    `draft.previous = [...(draft.previous ?? []), before];`,
    `draft.previous = [before];`,
  ],
  [`Ф2: описание не снимается`, A, `      delete draft.text;\n`, ``],
  [`Ф2: день не снимается`, A, `      delete draft.dueAt;\n`, ``],
  [
    `Ф2: activityIds без предела 100`,
    L,
    `activityIds: v.pipe(\n      idsOf('мероприятия')`,
    `activityIds: v.pipe(\n      v.optional(v.array(F.uuid('мероприятия')))`,
  ],
  [
    `Ф2: polisIds без предела 100`,
    L,
    `polisIds: v.pipe(\n      idsOf('полиса')`,
    `polisIds: v.pipe(\n      v.optional(v.array(F.uuid('полиса')))`,
  ],
  [
    `Ф2: aboutIds без предела 100`,
    L,
    `aboutIds: v.pipe(\n      idsOf('дела')`,
    `aboutIds: v.pipe(\n      v.optional(v.array(F.uuid('дела')))`,
  ],
  [
    `Ф2: kinds без предела 100`,
    L,
    `v.optional(namedUpTo(F.string('Вид')))`,
    `v.optional(v.array(F.string('Вид')))`,
  ],
  [
    `Ф2: personIds без предела 100`,
    L,
    `namedUpTo(ActivityFields.personId)`,
    `v.array(ActivityFields.personId)`,
  ],
  [
    `Ф2: states без предела 100`,
    L,
    `namedUpTo(PersonStateVo)`,
    `v.array(PersonStateVo)`,
  ],
  [`Ф2: list: незнакомое поле`, L, `input: actionInput(`, `input: v.object(`],
  [
    `Ф2: list без guest`,
    L,
    `callers: ['guest', 'user', 'system']`,
    `callers: ['user', 'system']`,
  ],
  [
    `Ф2: порядок в один миг`,
    R,
    `ORDER BY opened DESC, rowid DESC`,
    `ORDER BY opened DESC, rowid`,
  ],
  [
    `Ф2: порядок по старым`,
    R,
    `ORDER BY opened DESC, rowid DESC`,
    `ORDER BY opened, rowid DESC`,
  ],
  [`Ф2: closedAfter: > → >=`, R, `add('closed > ?'`, `add('closed >= ?'`],
  [`Ф2: человек или состояние`, R, `.join(' AND ')})\``, `.join(' OR ')})\``],
  [
    `Ф2: страница без предела`,
    R,
    `LIMIT ? OFFSET ?`,
    `LIMIT max(?, 1000) OFFSET ?`,
  ],
  [
    `Ф2: limit 50 -> 51`,
    'platform/kernel/src/page.ts',
    `PAGE_MAX = 50`,
    `PAGE_MAX = 51`,
  ],
  [
    `Ф2: предел в мегабайт снят`,
    'platform/kernel/src/page.ts',
    `at > 0 && bytes > PAGE_BYTES`,
    `at > 0 && bytes < 0`,
  ],
];

const only = process.argv[2] ?? '';
const copy = mkdtempSync(join(tmpdir(), 'polis-mutants-'));
/** Упавшие тесты; пусто — всё зелёное. */
function failed(): string[] {
  const { exitCode, stdout, stderr } = Bun.spawnSync(
    ['bun', 'test', ...TESTS],
    {
      ...{ cwd: copy, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' },
    },
  );
  if (exitCode === 0) return [];
  const names = `${stderr}${stdout}`.match(/^\(fail\) .*(?= \[)/gm);
  return names ?? ['не запустилось'];
}
try {
  cpSync(ROOT, copy, {
    ...{ recursive: true, verbatimSymlinks: true },
    filter: (from) => relative(ROOT, from).split('/')[0] !== '.git',
  });
  const before = failed();
  if (before.length > 0) throw new Error(`красно до поломок: ${before}`);
  /** Снимок `docs/state` в гейте: видит описание операций. */
  const isInDocs = () =>
    Bun.spawnSync(['bun', 'run', 'docs:gen:check'], {
      ...{ cwd: copy, stdin: 'ignore', stdout: 'ignore', stderr: 'ignore' },
    }).exitCode !== 0;
  if (isInDocs()) throw new Error('снимок документации разошёлся до поломок');
  let survived = 0;
  for (const [name, file, from, to] of MUTANTS) {
    if (!name.includes(only)) continue;
    const path = join(copy, file);
    const source = readFileSync(path, 'utf8');
    if (source.split(from).length !== 2) {
      throw new Error(`«${name}»: место не найдено или не одно`);
    }
    writeFileSync(
      path,
      source.replace(from, () => to),
    );
    const tests = failed();
    if (tests.length === 0 && isInDocs()) tests.push('только docs:gen:check');
    writeFileSync(path, source);
    if (tests.length === 0) survived += 1;
    console.log(`${tests.length ? 'поймана' : 'ВЫЖИЛА '} ${name}`);
    for (const test of tests.slice(0, 3)) console.log(`    ${test}`);
  }
  console.log(`выжило: ${survived}`);
} finally {
  rmSync(copy, { recursive: true });
}

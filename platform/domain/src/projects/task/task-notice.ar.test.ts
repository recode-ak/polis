import { describe, expect, it } from 'bun:test';
import type { DomainError, Result } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { type AppTask, type CreateTask, TaskAr } from './task.ar';

// Вести приложению: кому досталась задача, кто отказался и чем кончилось.

const ID = testUuid('task');
const [POLIS, TEAM] = [testUuid('polis'), testUuid('team')];
const [ANNA, VERA] = [testUuid('anna'), testUuid('vera')];
const [OLEG, GULNARA] = [testUuid('oleg'), testUuid('gulnara')];
const T0 = Date.UTC(2026, 11, 28);
const T1 = Date.UTC(2027, 0, 11);
const DEV = 'u7-dev';
const SCHOOL = 'open-school';
const reason = 'Уезжаю';
const GOAL = testUuid('goal');

const KINDS = ['opened', 'settled', 'refused'];
/** Вести с прошлого вопроса: какая и что в ней. */
const told = (task: TaskAr): readonly object[] =>
  task
    .pullEvents()
    .map(({ name, payload }) => ({ kind: name.split('.').at(-1), payload }))
    .filter(({ kind = '' }) => KINDS.includes(kind));

const about = { app: DEV, taskId: ID, polisId: POLIS };
const openedTo = (...ids: readonly string[]) =>
  ids.map((personId) => ({ kind: 'opened', payload: { ...about, personId } }));
const settled = (outcome: string) => ({
  kind: 'settled',
  payload: { ...about, outcome, authorId: ANNA },
});

type People = Pick<CreateTask, 'assigneeId' | 'personIds'>;
const create = (people: People, ownerApp?: string, by = ANNA) =>
  expectOk(
    TaskAr.create(
      { uuid: ID, polisId: POLIS, text: 'Позвонить', ...people },
      by,
      T0,
      ownerApp,
    ),
  );
/** Поставлена раньше: вести о ней уже ушли. */
const stored = (people: People) => TaskAr.restore(create(people).snapshot());
const LIST = { personIds: [VERA, OLEG] };

describe('поручение: досталась', () => {
  it('исполнителю — одна весть, списку — каждому по одной; повтор в списке не в счёт', () => {
    expect(told(create({ assigneeId: VERA }, DEV))).toEqual(openedTo(VERA));
    const list = { personIds: [VERA, OLEG, VERA] };
    expect(told(create(list, DEV))).toEqual(openedTo(VERA, OLEG));
  });

  it('самому поставившему — нет: ни себе одному, ни в списке', () => {
    expect(told(create({ assigneeId: ANNA }, DEV))).toEqual([]);
    const list = { personIds: [ANNA, OLEG] };
    expect(told(create(list, DEV))).toEqual(openedTo(OLEG));
  });

  it('хозяин не назван — вестей нет, запись прежняя', () => {
    const events = create(LIST).pullEvents();
    expect(events.map(({ name }) => name)).toEqual(['projects.task.created']);
  });

  it('весть идёт после записи истории, и слов в ней нет', () => {
    const events = create({ assigneeId: VERA }, DEV).pullEvents();
    expect(events.map(({ name }) => name as string)).toEqual([
      'projects.task.created',
      'projects.task.opened',
    ]);
    expect(JSON.stringify(events[1])).not.toContain('Позвонить');
  });

  it('назначили другого — только ему', () => {
    const task = stored({ assigneeId: VERA });
    expectOk(task.assign({ assigneeId: OLEG, reason }, ANNA, T1, DEV));
    expect(told(task)).toEqual(openedTo(OLEG));
  });

  it('новый список — только тем, кого в деле не было', () => {
    const task = stored(LIST);
    const personIds = [OLEG, GULNARA, VERA];
    expectOk(task.assign({ personIds, reason }, ANNA, T1, DEV));
    expect(told(task)).toEqual(openedTo(GULNARA));
  });

  it('взявшего из списка сменил другой из него же — он уже знает', () => {
    const task = stored(LIST);
    expectOk(task.take(VERA, T1));
    expect(told(task)).toEqual([]);
    expectOk(task.assign({ assigneeId: OLEG, reason }, ANNA, T1, DEV));
    expect(told(task)).toEqual([]);
  });

  it('исполнителя сменил список, где он же, — ему молча', () => {
    const task = stored({ assigneeId: VERA });
    expectOk(task.assign({ ...LIST, reason }, ANNA, T1, DEV));
    expect(told(task)).toEqual(openedTo(OLEG));
  });

  it('назначил себя — молча; отказавшегося позвали снова — досталась снова', () => {
    const own = stored({ assigneeId: VERA });
    expectOk(own.assign({ assigneeId: ANNA, reason }, ANNA, T1, DEV));
    expect(told(own)).toEqual([]);

    const task = stored(LIST);
    expectOk(task.decline(reason, OLEG, T1));
    told(task);
    expectOk(task.assign({ ...LIST, reason }, ANNA, T1, DEV));
    expect(told(task)).toEqual(openedTo(OLEG));
  });
});

describe('поручение: отказ и закрытие', () => {
  it('отказался один из списка — весть автору, задача жива', () => {
    const task = stored(LIST);
    expectOk(task.decline(reason, VERA, T1, DEV));
    const payload = { ...about, personId: VERA, authorId: ANNA };
    expect(told(task)).toEqual([{ kind: 'refused', payload }]);
  });

  it('отказался последний — задача закрыта, второй вести нет', () => {
    const task = stored({ assigneeId: VERA });
    expectOk(task.decline(reason, VERA, T1, DEV));
    expect(told(task)).toEqual([settled('declined')]);
  });

  type Close = (task: TaskAr, owner?: string) => Result<void, DomainError>;
  const ways: readonly (readonly [string, Close])[] = [
    ['done', (task, owner) => task.complete(VERA, T1, owner)],
    ['cancelled', (task, owner) => task.cancel(reason, ANNA, T1, owner)],
    ['became', (task, owner) => task.become(GOAL, ANNA, T1, owner)],
    ['declined', (task, owner) => task.decline(reason, VERA, T1, owner)],
  ];
  it.each(ways)(
    '%s — одна весть; хозяина нет — ни одной; закрытую — отказ без вести',
    (outcome, close) => {
      const task = stored({ assigneeId: VERA });
      expectOk(close(task, DEV));
      expect(told(task)).toEqual([settled(outcome)]);
      expectErr(close(task, DEV), 'TASK_CLOSED');
      expect(told(task)).toEqual([]);

      const silent = stored({ assigneeId: VERA });
      expectOk(close(silent));
      expect(told(silent)).toEqual([]);
    },
  );

  it('из списка отказался один без хозяина — вести нет', () => {
    const task = stored(LIST);
    expectOk(task.decline(reason, VERA, T1));
    expect(told(task)).toEqual([]);
  });
});

describe('задача приложения', () => {
  const marks = { kind: 'joinRequest', key: 'g1', refs: { groupId: 'g1' } };
  const said: AppTask = {
    ...marks,
    ...{ polisId: POLIS, text: 'Заявка', personIds: [VERA, OLEG] },
  };
  const own = { app: SCHOOL, taskId: ID, polisId: POLIS };
  const openedApp = (...ids: readonly string[]) =>
    ids.map((personId) => ({
      kind: 'opened',
      payload: { ...own, personId, ...marks },
    }));
  const open = (more: Partial<AppTask> = {}) =>
    expectOk(TaskAr.createByApp({ uuid: ID, ...said, ...more }, SCHOOL, T0));
  const again = (task: TaskAr, more: Partial<AppTask> = {}) =>
    task.restate({ ...said, wasGoal: null, ...more }, T1);

  it('открыта — каждому из списка, с видом, ключом и refs', () => {
    expect(told(open())).toEqual(openedApp(VERA, OLEG));
  });

  it('добавили человека — только ему; сменили текст — никому', () => {
    const task = TaskAr.restore(open().snapshot());
    expectOk(again(task, { personIds: [VERA, OLEG, ANNA] }));
    expect(told(task)).toEqual(openedApp(ANNA));
    const more = { personIds: [VERA, OLEG, ANNA], text: 'Другое' };
    expectOk(again(task, more));
    expect(told(task)).toEqual([]);
  });

  it('в вести — полис и refs, какие стали', () => {
    const task = TaskAr.restore(open().snapshot());
    const refs = { groupId: 'g2' };
    expectOk(again(task, { polisId: TEAM, refs, personIds: [ANNA] }));
    expect(told(task)).toMatchObject([
      { payload: { polisId: TEAM, refs, personId: ANNA } },
    ]);
  });

  it('убрали из списка и вернули — досталась снова', () => {
    const task = TaskAr.restore(open().snapshot());
    expectOk(again(task, { personIds: [OLEG] }));
    expect(told(task)).toEqual([]);
    expectOk(again(task));
    expect(told(task)).toEqual(openedApp(VERA));
  });

  it('тихо — вестей нет, в задаче и записи следа нет; громкий повтор этим же людям молчит', () => {
    const task = open({ quiet: true });
    expect(task.snapshot()).toEqual(open().snapshot());
    expect(task.pullEvents()).toEqual([
      expect.objectContaining({ name: 'projects.task.appOpened' }),
    ]);
    expect(JSON.stringify(task.snapshot())).not.toContain('quiet');
    expectErr(again(task), 'TASK_NOTHING_CHANGED');
    expectOk(again(task, { personIds: [VERA, OLEG, ANNA], quiet: true }));
    expect(told(task)).toEqual([]);
    expectOk(again(task, { personIds: [ANNA, GULNARA] }));
    expect(told(task)).toEqual(openedApp(GULNARA));
  });

  it.each(['done', 'declined', 'expired', 'cancelled'] as const)(
    'закрыта, %s, — весть с видом и ключом, автора нет; открытая тихо — тоже',
    (outcome) => {
      const task = TaskAr.restore(open({ quiet: true }).snapshot());
      expectOk(task.close(outcome, T1));
      const { kind, key } = marks;
      expect(told(task)).toEqual([
        { kind: 'settled', payload: { ...own, outcome, kind, key } },
      ]);
    },
  );
});

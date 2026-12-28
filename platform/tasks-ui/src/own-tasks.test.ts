import { describe, expect, it } from 'bun:test';
import { OwnTasks } from './own-tasks';
import {
  APP,
  appTask,
  dec,
  errand,
  id,
  KIND,
  listed,
  NOBODYS,
  offered,
  POLIS,
  SCHOOL,
} from './tasks-ui.fixture';

const OWN = new OwnTasks(APP, [
  listed(POLIS, { ownerApp: APP }),
  listed(SCHOOL, { ownerApp: 'school' }),
  listed(NOBODYS),
]);

const names = (tasks: readonly { text: string }[]) =>
  tasks.map(({ text }) => text);

describe('Свои задачи приложения', () => {
  it.each([
    ['закрытого', { closed: { at: dec(2), basis: 'решили' } }],
    ['вложенного', { parentId: SCHOOL.polisId }],
  ])('поручения своего %s полиса видны', (_, over) => {
    const own = new OwnTasks(APP, [listed(POLIS, { ownerApp: APP, ...over })]);

    expect(own.has(errand('своя'))).toBe(true);
  });

  it('вложенный полис хозяина не наследует', () => {
    const own = new OwnTasks(APP, [
      listed(SCHOOL, { ownerApp: APP }),
      listed(POLIS, { parentId: SCHOOL.polisId }),
    ]);

    expect(own.has(errand('ничья'))).toBe(false);
  });

  const all = [
    errand('поручение', { since: dec(22) }),
    // Открыта сегодня, а ждёт давно: день называет приложение.
    { ...appTask('укроп', { since: dec(1) }), since: dec(26) },
    errand('из школы', { polis: SCHOOL, since: dec(1) }),
    errand('ничья', { polis: NOBODYS, since: dec(1) }),
    appTask('чужая', { name: 'school', since: dec(1) }),
    { ...appTask('в школе', { since: dec(24) }), polis: SCHOOL },
    offered('предложенное', { since: dec(3) }),
  ];

  it('ждущие — только свои, дольше ждущие первыми', () => {
    const before = names(all);

    expect(names(OWN.waiting(all))).toEqual([
      'укроп',
      'предложенное',
      'поручение',
      'в школе',
    ]);
    expect(names(all)).toEqual(before);
  });

  it('задачи приложения и поручения — порознь, порядок тот же', () => {
    const { ofApp, errands } = OWN.apart(all);

    expect(ofApp.map(({ app }) => app.key)).toEqual(['укроп', 'в школе']);
    expect(names(errands)).toEqual(['предложенное', 'поручение']);
  });

  it('по адресу — задача по id или по виду с ключом', () => {
    const tasks = [
      appTask('другая', { kind: 'garden.form', key: 'общий' }),
      appTask('редис', { key: 'общий' }),
      errand('поручение'),
    ];

    expect(OWN.find(tasks, { taskId: id('поручение') })).toBe(tasks[2]);
    expect(OWN.find(tasks, { kind: KIND, key: 'общий' })).toBe(tasks[1]);
  });

  it.each([
    ['нет такой', { taskId: id('нет такой') }],
    ['нет такого ключа', { kind: KIND, key: 'нет' }],
    ['поручение чужого полиса', { taskId: id('из школы') }],
    ['поручение ничьего полиса', { taskId: id('ничья') }],
    ['задача другого приложения', { kind: KIND, key: 'чужая' }],
  ])('по адресу %s — ответ один', (_, at) => {
    expect(OWN.find(all, at)).toBeUndefined();
  });
});

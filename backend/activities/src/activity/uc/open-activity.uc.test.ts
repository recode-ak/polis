import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import {
  ACTIVITY,
  ActivitiesStand,
  ALIEN,
  ALONE,
  AUTHOR,
  as,
  behind,
  GOAL,
  GROUP,
  GUEST,
  MARK,
  MENTOR,
  type OpenInput,
  OWN,
  openInput,
  PEER,
  PROJECT,
  SCHOOL,
  T0,
  T1,
  TASK,
  VERA,
} from '../../activities.fixture';

let stand: ActivitiesStand;
beforeEach(() => {
  stand = new ActivitiesStand();
});

const at = (kind: 'project' | 'task', id: string): OpenInput => ({
  ...{ ...openInput, about: { kind, id } },
});

describe('OpenActivityUc', () => {
  it('заводит у дела и зовёт названных; заведший — человек запроса', async () => {
    expect(expectOk(await stand.open())).toEqual({
      opened: true,
      openedAt: T0,
    });
    const { people: _, ...said } = openInput;
    const invited = { invitedAt: T0, invitedBy: AUTHOR, since: T0 };
    expect(expectOk(await stand.get())).toEqual({
      ...{ ...said, app: SCHOOL, polisId: GROUP },
      ...{ openedAt: T0, openedBy: AUTHOR },
      people: [
        { personId: VERA, as: PEER, ...invited, state: 'invited', marks: [] },
        { personId: MARK, as: MENTOR, ...invited, state: 'invited', marks: [] },
      ],
    } as never);
  });

  it('без человека за вызовом заводит приложение; звать никого не надо', async () => {
    const { people: _, ...alone } = openInput;
    expectOk(await stand.open(alone, ALONE));
    const got = expectOk(await stand.get());
    expect(got.openedBy).toBeUndefined();
    expect(got.people).toEqual([]);
  });

  it.each([
    ['цель — полис, где стоит', at('project', GOAL), GROUP],
    ['проект со своим полисом — его полис', at('project', PROJECT), OWN],
    ['задача — полис, где стоит', at('task', TASK), GROUP],
  ])('%s', async (_name, input, polisId) => {
    expectOk(await stand.open(input));
    const { about } = input;
    expect(expectOk(await stand.get())).toMatchObject({ about, polisId });
  });

  it.each([
    ['проекта нет', at('project', testUuid('no')), 'PROJECT_NOT_FOUND'],
    ['задачи нет', at('task', testUuid('no')), 'TASK_NOT_FOUND'],
    ['задача названа проектом', at('project', TASK), 'PROJECT_NOT_FOUND'],
  ] as const)('%s — отказ, ничего не записано', async (_name, input, code) => {
    expectErr(await stand.open(input), code);
    expect(await stand.stored()).toBeUndefined();
  });

  it('полис закрыт — отказ; смотрим свой полис проекта, а не соседний', async () => {
    stand.closedPolises.add(OWN);
    expectErr(await stand.open(at('project', PROJECT)), 'POLIS_CLOSED');
    expect(await stand.stored()).toBeUndefined();
    expectOk(await stand.open(at('project', GOAL)));
  });

  it.each([
    ['чужое', 'u7-dev'],
    ['cli', 'cli'],
    ['без подписи', null],
  ])('приложение не ведёт полис — %s — ACCESS_DENIED', async (_name, app) => {
    expectErr(await stand.open(openInput, ALONE, app), 'ACCESS_DENIED');
    expect(await stand.stored()).toBeUndefined();
  });

  it('хозяин у полиса не назван — без подписи тоже нельзя', async () => {
    stand.owners.delete(GROUP);
    expectErr(await stand.open(openInput, ALONE, null), 'ACCESS_DENIED');
  });

  it('хозяин — у полиса дела: свой полис проекта ведёт другое приложение', async () => {
    stand.owners.set(OWN, 'u7-dev');
    expectErr(await stand.open(at('project', PROJECT)), 'ACCESS_DENIED');
    expectOk(await stand.open(at('project', PROJECT), ALONE, 'u7-dev'));
  });

  it('человек и гость сами не заводят', async () => {
    for (const caller of [as(AUTHOR), GUEST]) {
      expectErr(await stand.open(openInput, caller), 'UNAUTHORIZED');
    }
    expect(stand.asked).toBe(0);
  });

  it('соседи не ответили — отказ, а не полузапись', async () => {
    stand.broken = true;
    expect((await stand.open()).ok).toBe(false);
    expect(await stand.stored()).toBeUndefined();
  });
});

describe('повтор openActivity', () => {
  const other: OpenInput = {
    ...{ ...openInput, title: 'Иначе', text: 'Другое' },
    people: [{ personId: ALIEN, as: PEER }],
  };

  it('верна первая запись, новых людей не зовёт, соседей не спрашивает', async () => {
    expectOk(await stand.open());
    const [before, asked] = [await stand.stored(), stand.asked];
    stand.ctx.setNow(T1);
    stand.broken = true;
    const again = expectOk(await stand.open(other, behind(VERA)));
    expect(again).toEqual({ opened: false, openedAt: T0 });
    expect(await stand.stored()).toEqual(before);
    expect(stand.asked).toBe(asked);
  });

  it('узнаётся и в закрытом полисе, и когда его ведёт другой', async () => {
    expectOk(await stand.open());
    stand.closedPolises.add(GROUP);
    stand.owners.set(GROUP, 'u7-dev');
    expect(expectOk(await stand.open()).opened).toBe(false);
  });

  it('уже кончилось — говорит, чем', async () => {
    expectOk(await stand.open());
    stand.ctx.setNow(T1);
    const ended = { outcome: 'failed', reason: 'Не пришли' } as const;
    expectOk(await stand.close(ended, behind(AUTHOR)));
    expect(expectOk(await stand.open())).toEqual({
      ...{ opened: false, openedAt: T0 },
      closed: { ...ended, at: T1, by: AUTHOR },
    });
  });

  it.each([
    ['другой вид', { ...openInput, kind: 'pair' }],
    ['другое дело', at('project', PROJECT)],
    ['задача вместо цели', at('task', TASK)],
  ])('тот же id, %s — ACTIVITY_ID_TAKEN', async (_name, input) => {
    expectOk(await stand.open());
    const before = await stand.stored();
    expectErr(await stand.open(input), 'ACTIVITY_ID_TAKEN');
    expect(await stand.stored()).toEqual(before);
  });

  it('полис закрыт, а вид другой — сначала о занятом id', async () => {
    expectOk(await stand.open());
    stand.closedPolises.add(GROUP);
    const input = { ...openInput, kind: 'pair' };
    expectErr(await stand.open(input), 'ACTIVITY_ID_TAKEN');
  });

  it('другое приложение: не хозяин — ACCESS_DENIED, новый хозяин — id занят', async () => {
    expectOk(await stand.open());
    expectErr(await stand.open(openInput, ALONE, 'u7-dev'), 'ACCESS_DENIED');
    stand.owners.set(GROUP, 'u7-dev');
    const taken = await stand.open(openInput, ALONE, 'u7-dev');
    expectErr(taken, 'ACTIVITY_ID_TAKEN');
  });
});

describe('вход openActivity', () => {
  const people = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      ...{ personId: testUuid(`p-${i}`), as: PEER },
    }));

  const called = (role: object) => [
    { personId: VERA, as: { ...PEER, ...role } },
  ];

  it('100 человек, названо по пределу — годится', async () => {
    const title = 'я'.repeat(500);
    const text = `${'я'.repeat(1999)}\n${'я'.repeat(2000)}`;
    const input = { ...openInput, title, text, people: people(100) };
    expectOk(await stand.open(input));
    expect(expectOk(await stand.get())).toMatchObject({ title, text });
  });

  it.each([
    ['101 человек', { people: people(101) }],
    ['человек дважды', { people: [...people(1), ...people(1)] }],
    ['пустое название', { title: ' ' }],
    ['название длиннее 500', { title: 'я'.repeat(501) }],
    ['вид длиннее 500', { kind: 'я'.repeat(501) }],
    ['ссылка длиннее 500', { link: 'я'.repeat(501) }],
    ['код роли длиннее 500', { people: called({ code: 'я'.repeat(501) }) }],
    [
      'подпись роли длиннее 500',
      { people: called({ label: 'я'.repeat(501) }) },
    ],
    ['слова длиннее 4000', { text: 'я'.repeat(4001) }],
    ['вид дела не из двух', { about: { kind: 'polis', id: GROUP } }],
    ['полис назван', { polisId: GROUP }],
    ['id не uuid', { activityId: 'review-7' }],
  ])('%s — INPUT_VALIDATION', async (_name, more) => {
    const res = await stand.open({ ...openInput, ...more } as OpenInput);
    expectErr(res, 'INPUT_VALIDATION');
    expect(stand.asked).toBe(0);
  });

  it('id занят чужим делом, но дела нет — сначала о деле', async () => {
    expectOk(await stand.open());
    const missing = at('task', testUuid('no'));
    expect(missing.activityId).toBe(ACTIVITY);
    expectErr(await stand.open(missing), 'TASK_NOT_FOUND');
  });
});

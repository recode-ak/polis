import { describe, expect, it } from 'bun:test';
import { expectOk, testUuid } from 'dmg-core/testing';
import { ProjectAr } from './project.ar';

// Цель, которую ведёт само приложение: автор записи — оно, а не человек.

const SCHOOL = { app: 'open-school' };
const [VERA, ANNA] = [testUuid('vera'), testUuid('anna')];
const T0 = Date.UTC(2026, 11, 28);
const T1 = Date.UTC(2027, 0, 11);

const about = { name: 'Сайт — Вера', result: 'Работает', managerId: VERA };
const open = () => {
  const goal = { uuid: testUuid('site'), polisId: testUuid('flow'), ...about };
  return expectOk(ProjectAr.create(goal, SCHOOL, T0));
};
/** Записи о прошлом, без вестей приложению. */
const recorded = (project: ProjectAr) =>
  project.pullEvents().filter(({ payload }) => 'no' in payload);

describe('ProjectAr: автор — приложение', () => {
  it('заведена: в записи app, человека нет', () => {
    const [created] = recorded(open());
    expect(created).toMatchObject({
      name: 'projects.project.created',
      payload: { no: 1, at: T0, ...SCHOOL },
    });
    expect(created?.payload).not.toHaveProperty('by');
  });

  it.each([
    [
      'выполнена',
      (goal: ProjectAr) => goal.complete(SCHOOL, T1, 'Прошли'),
      { words: { text: 'Прошли', at: T1 } },
    ],
    [
      'остановлена',
      (goal: ProjectAr) => goal.stop('Ушла', SCHOOL, T1),
      { reason: { text: 'Ушла', at: T1 } },
    ],
  ] as const)(
    '%s: у closed — app вместо by, и в людях никого лишнего',
    (_, act, said) => {
      const goal = open();
      goal.pullEvents();
      expectOk(act(goal));
      expect(goal.snapshot().closed).toEqual({
        ...{ record: 2, at: T1, ...SCHOOL, ...said },
      });
      expect(goal.details().closed).toEqual({ at: T1, ...SCHOOL, ...said });
      expect(goal.summary().closed).toEqual({ at: T1, ...SCHOOL, ...said });
      expect(goal.peopleIds()).toEqual([VERA]);
      const [closed] = recorded(goal);
      expect(closed?.payload).toMatchObject({ no: 2, at: T1, ...SCHOOL });
      expect(closed?.payload).not.toHaveProperty('by');
      expect(ProjectAr.restore(goal.snapshot()).snapshot()).toEqual(
        goal.snapshot(),
      );
    },
  );

  it.each([
    ['оба автора', { by: ANNA, ...SCHOOL }],
    ['ни одного', {}],
  ])('закрыта, %s — исключение', (_, authors) => {
    const row = open().snapshot();
    const reason = { text: 'Ушла', at: T1 };
    const closed = { record: 2, at: T1, reason, ...authors };
    expect(() =>
      ProjectAr.restore({ ...row, state: 'stopped', closed }),
    ).toThrow();
  });
});

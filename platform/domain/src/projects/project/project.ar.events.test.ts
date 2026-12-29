import { describe, expect, it } from 'bun:test';
import { expectOk } from 'dmg-core/testing';
import { ProjectAr } from './project.ar';
import { create, LEADER, OLEG, said, T0, T1, VERA } from './project.ar.fixture';

// Событие — запись истории: что стало, что было, кто и когда. Прошлое из него
// и читают, в самом проекте его нет.

const reason = 'Ждём тексты';

/** Что было до каждой перемены, начиная с нынешней. */
const wasOf = (project: ProjectAr) => said(project).map(({ was }) => was);

describe('ProjectAr: события', () => {
  it('каждое действие выпускает своё, целиком; номера — подряд', () => {
    const project = create({ customer: 'Мастерские', due: '2027-06-01' });
    let no = 1;
    let at = T1;
    /** Действие и то, что оно записало: вид и содержание, без общих полей. */
    const check = (
      by: string,
      act: (by: string, at: number) => { readonly ok: boolean },
      ...records: readonly (readonly [kind: string, content?: object])[]
    ) => {
      at += 1;
      expect(act(by, at).ok).toBe(true);
      const expected = records.map(([kind, content]) => {
        no += 1;
        return { kind, no, at, by, ...content };
      });
      expect(said(project)).toEqual(expected);
    };

    expect(said(project)).toEqual([
      {
        ...{ kind: 'created', no: 1, at: T0, by: LEADER, name: 'open-polis' },
        ...{ result: 'Любая компания живёт полисом', managerId: VERA },
        ...{ customer: 'Мастерские', due: '2027-06-01' },
      },
    ]);
    const portal = { name: 'Портал', customer: null };
    check(
      LEADER,
      (by, at) => project.changeDetails({ ...portal, reason }, by, at),
      [
        'changed',
        {
          ...{ ...portal, reason },
          was: { name: 'open-polis', customer: 'Мастерские' },
        },
      ],
    );
    const handed = { managerId: OLEG, reason };
    check(LEADER, (by, at) => project.assignManager(handed, by, at), [
      'managerAssigned',
      { ...handed, was: { managerId: VERA } },
    ]);
    const open = ProjectAr.restore(project.snapshot());
    check(LEADER, (by, at) => project.complete(by, at, 'Да'), [
      'completed',
      { words: 'Да' },
    ]);
    const fix = { record: no, field: 'words', text: 'Принято' } as const;
    check(
      LEADER,
      (by, at) => project.correctWords({ ...fix, was: 'Да' }, by, at),
      ['wordsCorrected', { ...fix, was: { text: 'Да' } }],
    );

    // Выполненный проект не остановить.
    expectOk(open.stop(reason, LEADER, at));
    const last = open.snapshot().lastRecord;
    expect(said(open)).toEqual([
      { kind: 'stopped', no: last, at, by: LEADER, reason },
    ]);
  });

  it('правка проекта: что было — только у изменённого, не было — null', () => {
    const project = create();
    project.pullEvents();
    const change = (news: object) =>
      expectOk(project.changeDetails({ ...news, reason }, LEADER, T1));
    change({ customer: 'Клиника', due: '2027-06-01' });
    change({ customer: null, name: 'Портал', result: 'Работает' });
    change({ customer: 'Мастерские', result: 'Живёт', due: null });
    change({ name: 'open-polis', due: '2027-06-01' });

    expect(wasOf(project)).toEqual([
      { customer: null, due: null },
      {
        ...{ customer: 'Клиника', name: 'open-polis' },
        result: 'Любая компания живёт полисом',
      },
      { customer: null, result: 'Работает', due: '2027-06-01' },
      { name: 'Портал', due: null },
    ]);
  });

  it('смена руководителя проекта: кто вёл до неё', () => {
    const project = create();
    project.pullEvents();
    for (const managerId of [OLEG, LEADER, VERA]) {
      expectOk(project.assignManager({ managerId, reason }, LEADER, T1));
    }
    expect(wasOf(project)).toEqual([
      { managerId: VERA },
      { managerId: OLEG },
      { managerId: LEADER },
    ]);
  });
});

import { describe, expect, it } from 'bun:test';
import { expectOk } from 'dmg-core/testing';
import { ProjectAr } from './project.ar';
import {
  create,
  LEADER,
  OLEG,
  said,
  stageInput,
  submission,
  T0,
  T1,
  VERA,
} from './project.ar.fixture';

// Событие — запись истории: что стало, что было, кто и когда. Прошлое из него
// и читают, в самом проекте его нет.

const reason = 'Ждём тексты';

/** Что было до каждой перемены, начиная с нынешней. */
const wasOf = (project: ProjectAr) => said(project).map(({ was }) => was);

describe('ProjectAr: события', () => {
  it('каждое действие выпускает своё, целиком; номера — подряд', () => {
    const project = create({ customer: 'Мастерские', due: '2027-06-01' });
    const first = { stage: 1 };
    const plan = stageInput('Замысел');
    const show = { ...stageInput('Показ'), due: '2027-02-15', before: 1 };
    const parts = [stageInput('Макет'), stageInput('Запуск')];
    const part = { due: '2027-02-15', before: 1, splitFrom: 2 };
    const sent = submission(1);
    const accepted = { ...first, words: 'Да' };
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
    check(OLEG, (by, at) => project.addStage(plan, by, at), [
      'stageAdded',
      { ...first, ...plan },
    ]);
    check(OLEG, (by, at) => project.addStage(show, by, at), [
      'stageAdded',
      { stage: 2, ...show },
    ]);
    const edited = { ...first, check: 'Прочесть' };
    check(OLEG, (by, at) => project.changeStage(edited, by, at), [
      'stageChanged',
      { ...edited, was: { check: plan.check } },
    ]);
    const moved = { ...first, due: '2027-02-01' };
    check(OLEG, (by, at) => project.moveStageDue(moved, by, at), [
      'stageDueMoved',
      { ...moved, was: { due: null } },
    ]);
    const split = { stage: 2, reason };
    check(
      OLEG,
      (by, at) => project.splitStage({ ...split, parts }, by, at),
      ['stageSplit', split],
      ['stageAdded', { stage: 3, ...parts[0], ...part }],
      ['stageAdded', { stage: 4, ...parts[1], ...part }],
    );
    for (const stage of [3, 4]) {
      const removed = { stage, reason };
      check(OLEG, (by, at) => project.removeStage(removed, by, at), [
        'stageRemoved',
        removed,
      ]);
    }
    check(OLEG, (by, at) => project.startStage(1, by, at), [
      'stageStarted',
      first,
    ]);
    const submit = (by: string, at: number) =>
      project.submitStage(sent, by, at);
    check(OLEG, submit, ['stageSubmitted', sent]);
    const returned = { ...first, words: 'Нет цен' };
    check(LEADER, (by, at) => project.returnStage(returned, by, at), [
      'stageReturned',
      returned,
    ]);
    check(OLEG, submit, ['stageSubmitted', sent]);
    const own = { ...accepted, basis: 'own' } as const;
    check(LEADER, (by, at) => project.acceptStage(own, by, at), [
      'stageAccepted',
      accepted,
    ]);
    const open = ProjectAr.restore(project.snapshot());
    check(LEADER, (by, at) => project.complete(by, at), ['completed']);
    const fix = { record: no - 1, field: 'words', text: 'Принято' } as const;
    check(
      LEADER,
      (by, at) => project.correctWords({ ...fix, was: 'Да' }, by, at),
      ['wordsCorrected', { ...fix, was: { text: 'Да' } }],
    );

    // Пятнадцатый вид: выполненный проект не остановить.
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

  it('стадия: прежний текст — только у изменённого, срока не было — null', () => {
    const project = create();
    expectOk(project.addStage(stageInput('Показ'), VERA, T0));
    expectOk(project.addStage(stageInput('Замысел'), VERA, T0));
    project.pullEvents();
    const stage = 2;
    const { result, check } = stageInput('Замысел');
    const change = (news: object) =>
      expectOk(project.changeStage({ stage, ...news }, VERA, T1));
    change({ name: 'Суть', result: 'Текст' });
    change({ name: 'Замысел', check: 'Прочесть' });
    change({ result, check });
    for (const due of ['2027-02-15', '2027-03-01', null, '2027-02-15']) {
      expectOk(project.moveStageDue({ stage, due, reason }, VERA, T1));
    }

    expect(wasOf(project)).toEqual([
      { name: 'Замысел', result },
      { name: 'Суть', check },
      { result: 'Текст', check: 'Прочесть' },
      { due: null },
      { due: '2027-02-15' },
      { due: '2027-03-01' },
      { due: null },
    ]);
  });
});

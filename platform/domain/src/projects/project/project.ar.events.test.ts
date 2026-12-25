import { describe, expect, it } from 'bun:test';
import { expectOk } from 'dmg-core/testing';
import { ProjectAr } from './project.ar';
import {
  ID,
  LEADER,
  OLEG,
  POLIS,
  stageInput,
  submission,
  T0,
  T1,
  VERA,
} from './project.ar.fixture';

// Событие — запись истории: слова в нём первые, а не нынешние, а не
// названного раньше срока стадии — `null`.

const reason = 'Ждём тексты';

const create = (extra: { customer?: string; due?: string } = {}) => {
  const said = { name: 'open-polis', result: 'Работает', managerId: VERA };
  const input = { uuid: ID, polisId: POLIS, ...said, ...extra };
  return expectOk(ProjectAr.create(input, LEADER, T0));
};

/** Без полей со значением `undefined`: их нет и в файле. */
const asJson = (value: unknown) => JSON.parse(JSON.stringify(value));

/** Что было до каждой перемены, начиная с нынешней. */
const wasOf = (project: ProjectAr) =>
  project
    .pullEvents()
    .map(({ payload }) => asJson('was' in payload ? payload.was : null));

/** Слова записи с редакциями — первой редакцией, как в событии. */
const original = (value: unknown) => {
  if (typeof value !== 'object' || value === null) return value;
  if (!('text' in value && 'at' in value)) return value;
  const { previous, text } = value as {
    text: string;
    previous?: { text: string }[];
  };
  return previous?.[0]?.text ?? text;
};

/** Запись истории такой, каким было её событие. */
const asEvent = (record: ReturnType<ProjectAr['history']>[number]) => {
  const { kind, ...said } = asJson(record);
  const payload = Object.fromEntries(
    Object.entries(said).map(([key, value]) => [key, original(value)]),
  );
  if (kind === 'stageDueMoved') {
    payload.due ??= null;
    payload.was = { due: said.was.due ?? null };
  }
  return { name: `projects.project.${kind}`, payload };
};

describe('ProjectAr: события', () => {
  it('на каждую запись любого вида — одно событие с её содержанием', () => {
    let at = T1;
    const next = () => {
      at += 1;
      return at;
    };
    const project = create({ customer: 'Мастерские' });
    const change = (said: object) =>
      expectOk(project.changeDetails({ ...said, reason }, LEADER, next()));
    change({ name: 'Портал', customer: null });
    change({ customer: 'Клиника', due: '2027-06-01', result: 'Живёт' });
    const handed = { managerId: OLEG, reason };
    expectOk(project.assignManager(handed, LEADER, next()));
    expectOk(project.addStage(stageInput('Замысел'), OLEG, next()));
    const second = { ...stageInput('Показ'), due: '2027-02-15', before: 1 };
    expectOk(project.addStage(second, OLEG, next()));
    const edited = { stage: 1, check: 'Прочесть' };
    expectOk(project.changeStage(edited, OLEG, next()));
    for (const due of ['2027-02-01', null]) {
      const moved = { stage: 1, due, reason };
      expectOk(project.moveStageDue(moved, OLEG, next()));
    }
    const parts = [stageInput('Макет'), stageInput('Запуск')];
    expectOk(project.splitStage({ stage: 2, parts, reason }, OLEG, next()));
    for (const stage of [3, 4]) {
      expectOk(project.removeStage({ stage, reason }, OLEG, next()));
    }
    expectOk(project.startStage(1, OLEG, next()));
    expectOk(project.submitStage(submission(1), OLEG, next()));
    const returned = { stage: 1, words: 'Нет цен' };
    expectOk(project.returnStage(returned, LEADER, next()));
    expectOk(project.submitStage(submission(1), OLEG, next()));
    const accepted = { stage: 1, words: 'Да', basis: 'customer' } as const;
    expectOk(project.acceptStage(accepted, LEADER, next()));
    const closed = ProjectAr.restore(project.snapshot());
    expectOk(project.complete(LEADER, next()));
    for (const text of ['Нет цен и сроков', 'Нет сроков', 'Нет цен']) {
      const fix = { record: 17, field: 'words', text } as const;
      expectOk(project.correctWords(fix, LEADER, next()));
    }

    const history = project.history();
    const kinds = new Set(history.map(({ kind }) => kind));
    expect(kinds.size).toBe(14);
    expect(asJson(project.pullEvents())).toEqual(history.map(asEvent));

    // Пятнадцатый вид: выполненный проект не остановить.
    expectOk(closed.stop(reason, LEADER, next()));
    expect(asJson(closed.pullEvents())).toEqual(
      closed.history(at).map(asEvent),
    );
  });

  it('правка проекта: что было — только у изменённого, не было — null', () => {
    const project = create();
    project.pullEvents();
    const change = (said: object) =>
      expectOk(project.changeDetails({ ...said, reason }, LEADER, T1));
    change({ customer: 'Клиника', due: '2027-06-01' });
    change({ customer: null, name: 'Портал', result: 'Работает' });
    change({ customer: 'Мастерские', result: 'Живёт', due: null });
    change({ name: 'open-polis', due: '2027-06-01' });

    expect(wasOf(project)).toEqual([
      { customer: null, due: null },
      { customer: 'Клиника', name: 'open-polis' },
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
    const change = (said: object) =>
      expectOk(project.changeStage({ stage, ...said }, VERA, T1));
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

  it('исправление слов: что было — слова до него, а не первые', () => {
    const project = create();
    expectOk(project.stop('раз', LEADER, T1));
    project.pullEvents();
    for (const text of ['два', 'три', 'раз']) {
      const fix = { record: 2, field: 'reason', text } as const;
      expectOk(project.correctWords(fix, LEADER, T1));
    }
    expect(wasOf(project)).toEqual([
      { text: 'раз' },
      { text: 'два' },
      { text: 'три' },
    ]);
  });
});

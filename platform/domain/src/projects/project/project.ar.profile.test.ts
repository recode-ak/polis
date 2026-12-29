import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import type { ProjectAr } from './project.ar';
import {
  create,
  expectUntouched,
  LEADER,
  lastRecord,
  OLEG,
  T0,
  T1,
  T2,
  T3,
  T4,
  VERA,
} from './project.ar.fixture';

const reason = 'Заказчик попросил';

const change = (project: ProjectAr, said: object, at = T1) =>
  project.changeDetails({ ...said, reason }, LEADER, at);

const assign = (project: ProjectAr, managerId: string, at = T1) =>
  project.assignManager({ managerId, reason }, LEADER, at);

/** Переносы срока проекта: в нём самом и в списке. */
const moves = (project: ProjectAr) => [
  project.details().dueMoves,
  project.summary().dueMoves,
];

describe('ProjectAr.changeDetails', () => {
  const before = { customer: 'Мастерские', due: '2027-06-01' };

  it.each([
    ['имя', { name: 'polis' }],
    ['регистр имени', { name: 'Open-Polis' }],
    ['результат', { result: 'Работает' }],
    ['заказчик', { customer: 'Клиника' }],
    ['срок', { due: '2027-07-01' }],
  ])('%s: новое, остальное прежнее; в событии — только оно', (_, said) => {
    const project = create(before);
    const first = project.details();

    expectOk(change(project, said));

    const changedAt = 'result' in said ? { resultChangedAt: T1 } : {};
    const moved = 'due' in said ? { dueMoves: 1 } : {};
    const now = { ...first, ...said, ...changedAt, ...moved };
    expect(project.details()).toEqual(now);
    const [field] = Object.keys(said) as (keyof typeof first)[];
    const was = field && { [field]: first[field] };
    const mark = { kind: 'changed', no: 2, at: T1, by: LEADER };
    expect(lastRecord(project)).toEqual({ ...mark, ...said, reason, was });
  });

  it.each([
    ['результат', 'result', 'Работает', 'Любая компания живёт полисом'],
    ['заказчик', 'customer', 'Клиника', 'Мастерские'],
    ['срок', 'due', '2027-07-01', '2027-06-01'],
  ])('%s: вернуть прежнее можно, и это видно', (_, field, next, first) => {
    const project = create(before);
    expectOk(change(project, { [field]: next }, T1));

    expectOk(change(project, { [field]: first }, T2));

    expect(project.details()).toHaveProperty(field, first);
    expect(lastRecord(project)).toMatchObject({
      [field]: first,
      was: { [field]: next },
    });
  });

  it('всё сразу, а часть — прежняя: в событии только новое', () => {
    const project = create(before);
    const { name, result } = project.details();
    const said = { name, result, customer: 'Клиника', due: before.due };

    expectOk(change(project, said));

    expect(lastRecord(project)).toEqual({
      ...{ kind: 'changed', no: 2, at: T1, by: LEADER, reason },
      customer: 'Клиника',
      was: { customer: 'Мастерские' },
    });
  });

  it('заказчика и срок сняли — их нет, а в событии null', () => {
    const project = create(before);

    expectOk(change(project, { customer: null, due: null }));

    const { customer, due } = project.details();
    expect([customer, due]).toEqual([undefined, undefined]);
    expect(lastRecord(project)).toMatchObject({ customer: null, due: null });
  });

  it.each([
    ['ничего не названо', {}],
    ['имя то же', { name: 'open-polis' }],
    ['результат тот же', { result: 'Любая компания живёт полисом' }],
    ['заказчик тот же', { customer: 'Мастерские' }],
    ['срок тот же', { due: '2027-06-01' }],
  ])('%s — PROJECT_NOTHING_CHANGED', (_, said) => {
    const project = create(before);
    expectErr(change(project, said), 'PROJECT_NOTHING_CHANGED');
    expectUntouched(project, 1);
  });

  it('снять неназванное — PROJECT_NOTHING_CHANGED', () => {
    const project = create();
    for (const said of [{ customer: null }, { due: null }]) {
      expectErr(change(project, said), 'PROJECT_NOTHING_CHANGED');
    }
    expectUntouched(project, 1);
  });

  it('день правки результата — последней; правка имени его не двигает', () => {
    const project = create();
    expectOk(change(project, { result: 'Раз' }, T1));
    expectOk(change(project, { result: 'Два' }, T2));
    expectOk(change(project, { name: 'polis' }, T3));
    expect(project.details().resultChangedAt).toBe(T2);
  });

  it('первый срок — первый названный, хоть его сдвинули, сняли и назвали снова', () => {
    const project = create();
    expect(project.details().firstDue).toBeUndefined();
    const dues = ['2027-06-01', '2027-07-01', null, '2027-08-01'];
    const seen = dues.map((due) => {
      expectOk(change(project, { due }));
      const now = project.details();
      return [now.firstDue, now.due];
    });
    expect(seen).toEqual([
      ['2027-06-01', '2027-06-01'],
      ['2027-06-01', '2027-07-01'],
      ['2027-06-01', undefined],
      ['2027-06-01', '2027-08-01'],
    ]);
  });

  it('первый срок назван при заведении — он и остаётся', () => {
    const project = create(before);
    expectOk(change(project, { due: '2027-07-01' }));
    expect(project.details().firstDue).toBe('2027-06-01');
  });

  it.each([
    ['заведён со сроком', before, [], 0],
    ['назван впервые', {}, ['2027-06-01'], 0],
    ['назван и сдвинут', {}, ['2027-06-01', '2027-07-01'], 1],
    ['сдвинут и возвращён', before, ['2027-07-01', before.due], 2],
    ['снят и назван', before, [null, '2027-07-01'], 2],
    ['снят и назван прежним', before, [null, before.due], 2],
  ])('переносы срока проекта: %s', (_, extra, dues, count) => {
    const project = create(extra);
    for (const due of dues) expectOk(change(project, { due }));

    const { dueMoves, firstDue, due } = project.details();

    expect(dueMoves).toBe(count);
    expect([firstDue, due]).toEqual(['2027-06-01', dues.at(-1) ?? before.due]);
    expect(project.summary().dueMoves).toBe(count);
  });

  it('другая правка — не перенос, и вместе с тем же сроком; закрыли — счёт прежний', () => {
    const project = create(before);
    const dueMoves = () => project.details().dueMoves;
    expectOk(change(project, { name: 'А', due: before.due }));
    expect(dueMoves()).toBe(0);
    expectOk(change(project, { due: '2027-07-01' }));
    expectOk(change(project, { name: 'Б', due: '2027-07-01' }));
    expectOk(change(project, { customer: null, result: 'Р' }));
    expect(dueMoves()).toBe(1);

    expectOk(project.stop(reason, LEADER, T4));

    expect([dueMoves(), project.summary().dueMoves]).toEqual([1, 1]);
  });

  it.each([
    ['имя', { name: 'А' }],
    ['результат', { result: 'Р' }],
    ['заказчик', { customer: 'Клиника' }],
    ['заказчик снят', { customer: null }],
  ])(
    'новый срок одной правкой с другим (%s) — всё равно перенос',
    (_, said) => {
      const project = create(before);
      expectOk(change(project, { ...said, due: '2027-07-01' }));
      expect(moves(project)).toEqual([1, 1]);
    },
  );

  it('руководитель проекта, выполнение — счёт переносов прежний', () => {
    const project = create(before);
    expectOk(change(project, { due: '2027-07-01' }));
    expectOk(change(project, { due: before.due }));
    const acts = {
      'руководитель проекта': () => assign(project, OLEG, T4),
      выполнен: () => project.complete(LEADER, T4, 'Сдано'),
    };
    for (const [name, act] of Object.entries(acts)) {
      expect(act().ok).toBe(true);
      expect([name, ...moves(project)]).toEqual([name, 2, 2]);
    }
  });

  it('срока нет, правят имя — не перенос; назвали потом — всё ещё впервые', () => {
    const project = create();
    expectOk(change(project, { name: 'А' }));
    expectOk(change(project, { due: '2027-06-01' }));
    expect(project.details().dueMoves).toBe(0);
  });
});

describe('ProjectAr.hasHeldName', () => {
  it('нынешнее имя и все прежние; чужое — нет', () => {
    const project = create();
    expectOk(change(project, { name: 'Портал' }));
    expectOk(change(project, { name: 'Полис' }));
    expectOk(change(project, { result: 'Работает' }));

    const names = ['Open-Polis', ' портал ', 'полис', 'Замысел'];
    expect(names.map((name) => project.hasHeldName(name))).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(project.name).toBe('Полис');
    expect(project.snapshot().formerNames).toEqual(['open-polis', 'Портал']);
  });

  it('вернуть своё прежнее имя можно', () => {
    const project = create();
    expectOk(change(project, { name: 'Портал' }));
    expectOk(change(project, { name: 'open-polis' }));
    expect(project.details().name).toBe('open-polis');
  });
});

describe('ProjectAr.assignManager', () => {
  it('ведёт новый, прежний — уже нет; автор записи — кто сменил', () => {
    const project = create();

    expectOk(assign(project, OLEG));

    expect(project.details().managerId).toBe(OLEG);
    expect([VERA, OLEG].map((id) => project.isManagedBy(id))).toEqual([
      false,
      true,
    ]);
    expect(lastRecord(project)).toEqual({
      kind: 'managerAssigned',
      no: 2,
      at: T1,
      by: LEADER,
      managerId: OLEG,
      reason,
      was: { managerId: VERA },
    });
  });

  it('тот же, что и сейчас, — отказ; прежнего вернуть можно', () => {
    const project = create();
    expectErr(assign(project, VERA), 'PROJECT_NOTHING_CHANGED');
    expectUntouched(project, 1);
    expectOk(assign(project, OLEG));
    expectErr(assign(project, OLEG), 'PROJECT_NOTHING_CHANGED');
    expectOk(assign(project, VERA));
    expect(project.isManagedBy(VERA)).toBe(true);
  });
});

describe('ProjectAr.summary', () => {
  it('то же, что у проекта, без результата и полиса', () => {
    const project = create({ due: '2027-02-15' });
    const summary = project.summary();
    const details = project.details();
    expect(details).toMatchObject(summary);
    expect(summary).toEqual({
      projectId: details.projectId,
      since: T0,
      name: 'open-polis',
      customer: undefined,
      managerId: VERA,
      state: 'open',
      closed: undefined,
      due: '2027-02-15',
      firstDue: '2027-02-15',
      dueMoves: 0,
    });
  });
});

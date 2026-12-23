import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import type { ProjectAr } from './project.ar';
import {
  expectUntouched,
  LEADER,
  lastRecord,
  stageOf,
  T2,
  T3,
  withFirst,
} from './project.ar.fixture';
import type { AcceptanceBasis } from './project.state';

const accept = (project: ProjectAr, basis: AcceptanceBasis) =>
  project.acceptStage({ stage: 1, words: 'да', basis }, LEADER, T3);

const change = (project: ProjectAr, customer: string | null) =>
  expectOk(project.changeDetails({ customer, reason: 'так' }, LEADER, T2));

/** Как и с чьих слов: в проекте и в истории. */
const seen = (project: ProjectAr) => {
  const { basis, customer } = stageOf(project, 1)?.acceptance ?? {};
  const last = project.history().at(-1);
  const recorded = last?.kind === 'stageAccepted' && last.customer;
  return [basis, customer, recorded];
};

describe('как приняли, говорит принявший', () => {
  it.each([
    ['со слов заказчика', { customer: 'Мастерские' }, 'customer', 'Мастерские'],
    [
      'заказчик есть, а проверили сами',
      { customer: 'Клиника' },
      'own',
      undefined,
    ],
    ['для себя', {}, 'own', undefined],
  ] as const)('%s: в проекте и в истории одно', (_, extra, basis, named) => {
    const project = withFirst('submitted', extra);

    expectOk(accept(project, basis));

    expect(seen(project)).toEqual([basis, named, named]);
  });

  it('пометка в запись не идёт: её говорит имя заказчика', () => {
    const project = withFirst('submitted', { customer: 'Мастерские' });
    expectOk(accept(project, 'customer'));
    expect(lastRecord(project)).toEqual({
      kind: 'stageAccepted',
      no: 6,
      at: T3,
      by: LEADER,
      stage: 1,
      words: 'да',
      customer: 'Мастерские',
    });
  });

  it('заказчика назвали позже — можно и с его слов', () => {
    const project = withFirst('submitted');
    change(project, 'Мастерские');
    change(project, 'Клиника');
    expectOk(accept(project, 'customer'));
    expect(seen(project)).toEqual(['customer', 'Клиника', 'Клиника']);
  });

  it('заказчика нет или его сняли — PROJECT_CUSTOMER_ABSENT; своими — можно', () => {
    const cleared = withFirst('submitted', { customer: 'Мастерские' });
    change(cleared, null);
    for (const [project, records] of [
      [withFirst('submitted'), 5],
      [cleared, 6],
    ] as const) {
      expectErr(accept(project, 'customer'), 'PROJECT_CUSTOMER_ABSENT');
      expectUntouched(project, records);
      expect(stageOf(project, 1)?.state).toBe('submitted');

      expectOk(accept(project, 'own'));
      expect(seen(project)).toEqual(['own', undefined, undefined]);
    }
  });
});

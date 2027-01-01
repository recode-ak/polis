import { describe, expect, it } from 'bun:test';
import { testUuid } from 'dmg-core/testing';
import { type DealSteps, stateAt } from './deal-state';
import { ANN, at, BORIS, DAY, on, VERA } from './deeds.fixture';

const nested: DealSteps = {
  ...{ projectId: testUuid('goal'), name: 'Каталог', polisId: testUuid('co') },
  ...{ goalId: testUuid('outer'), managerId: BORIS, acceptorIds: [VERA] },
  since: { at: on(1) },
};
const { goalId: _, acceptorIds: __, ...top } = nested;
const AFTER = on(12, 6);
const state = (deal: Partial<DealSteps>, of: DealSteps = nested) =>
  stateAt({ ...of, ...deal }, DAY);
const started = { at: on(2), by: BORIS };

describe('stateAt: на чём дело стояло в конце промежутка', () => {
  it('вложенную завели и не начали — впереди, с мига заведения', () => {
    expect(state({})).toEqual({ step: 'next', at: on(1) });
  });

  it('начата — в работе, названо, кто ведёт; начнут после конца — ещё впереди', () => {
    const people = [BORIS];
    expect(state({ started })).toEqual({ step: 'started', at: on(2), people });
    expect(state({ started: { at: AFTER } })?.step).toBe('next');
  });

  it('сдана — ждёт тех, кто вправе принять', () => {
    const submitted = { at: at(10), by: BORIS };
    const people = [VERA];
    expect(state({ started, submitted })).toEqual({
      ...{ step: 'submitted', at: at(10), people },
    });
  });

  it('сдадут после конца — ещё в работе', () => {
    const submitted = { at: AFTER, by: BORIS };
    expect(state({ started, submitted })).toMatchObject({
      ...{ step: 'started', at: on(2) },
    });
  });

  it('принято после конца — ещё сдано', () => {
    const submitted = { at: at(10), by: BORIS };
    const closed = { at: AFTER, by: VERA };
    expect(state({ started, submitted, closed })?.step).toBe('submitted');
  });

  it('возвращена — снова в работе, с мига возврата', () => {
    const submitted = { at: at(10), by: BORIS };
    const returned = { at: at(11), by: VERA };
    expect(state({ started, submitted, returned })).toMatchObject({
      ...{ step: 'started', at: at(11) },
    });
  });

  it('вернут после конца — ещё сдано', () => {
    const submitted = { at: at(10), by: BORIS };
    const returned = { at: AFTER, by: VERA };
    const said = state({ started, submitted, returned });
    expect(said).toMatchObject({ step: 'submitted', at: at(10) });
  });

  it('вернули и сдали снова — сдано; сдали снова после конца — ещё в работе', () => {
    const returned = { at: at(11), by: VERA };
    const again = { at: at(12), by: BORIS };
    expect(state({ started, submitted: again, returned })).toMatchObject({
      ...{ step: 'submitted', at: at(12) },
    });
    const later = { at: AFTER, by: BORIS };
    expect(state({ started, submitted: later, returned })).toMatchObject({
      ...{ step: 'started', at: at(11) },
    });
  });

  it('принята — кем и когда', () => {
    const closed = { at: at(12), by: ANN };
    expect(state({ started, closed })).toEqual({
      ...{ step: 'accepted', at: at(12), people: [ANN] },
    });
  });

  it('закрыта до начала промежутка — earlier, как бы ни закрыли; в первый миг — нет', () => {
    const before = DAY.from - 1;
    for (const how of [{ by: VERA }, { app: 'school' }, { stopped: true }]) {
      const said = state({ closed: { at: before, ...how } as never });
      expect(said).toMatchObject({ at: before, earlier: true });
      const first = state({ closed: { at: DAY.from, ...how } as never });
      expect(first).not.toHaveProperty('earlier');
    }
    expect(state({ started })).not.toHaveProperty('earlier');
  });

  it('закрыло приложение — сделана, а не принята, и людей нет', () => {
    const closed = { at: at(12), app: 'open-school' };
    expect(state({ closed })).toEqual({ step: 'done', at: at(12) });
  });

  it('остановлена — и человеком, и приложением', () => {
    const stopped = { at: at(12), stopped: true } as const;
    const said = { step: 'stopped', at: at(12) } as const;
    expect(state({ closed: { ...stopped, by: VERA } })).toEqual(said);
    expect(state({ closed: { ...stopped, app: 'school' } })).toEqual(said);
  });

  it('верхняя открытая — всегда в работе; закрыл человек — принята', () => {
    expect(state({}, top)).toEqual({
      ...{ step: 'started', at: on(1), people: [BORIS] },
    });
    const closed = { at: at(12), by: VERA };
    expect(state({ closed }, top)?.step).toBe('accepted');
    const byApp = { at: at(12), app: 'open-school' };
    expect(state({ closed: byApp }, top)?.step).toBe('done');
  });

  it('перенесённое прошлое: закрыта в свой день, а не в день переноса', () => {
    const happened = { day: '2026-05-14', imported: true } as const;
    const said = state({ closed: { at: at(12), by: VERA, happened } });
    expect(said?.step).toBe('accepted');
    expect(said?.at).toBeLessThan(on(1));
  });

  it('заведена после конца — её ещё нет', () => {
    expect(state({ since: { at: AFTER } })).toBeUndefined();
  });
});

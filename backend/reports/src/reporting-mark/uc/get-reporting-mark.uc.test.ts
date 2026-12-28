import { beforeEach, describe, expect, it } from 'bun:test';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { ALONE } from '../../report/uc/report-uc.fixture';
import {
  COMPANY,
  FLOW,
  FLOW_DEAL,
  LEADER,
  LESSON,
  NEXT,
  ReportingMarkUcStand,
  SCHOOL,
  T0,
} from './reporting-mark-uc.fixture';

let stand: ReportingMarkUcStand;
beforeEach(() => {
  stand = new ReportingMarkUcStand();
});
const lesson = { goalId: LESSON };
const flow = { polisId: FLOW };
const active = async (target: Parameters<typeof stand.get>[0]) =>
  expectOk(await stand.get(target)).active;

describe('getReportingMark', () => {
  it('не помечено — пусто', async () => {
    expect(expectOk(await stand.get(lesson))).toEqual({});
  });

  it('О84: снаружи «чувствительное», внутри «авто» — внутри «авто»; сняли — внешняя, и место её', async () => {
    expectOk(await stand.set({ polisId: COMPANY }, 'sensitive', ALONE));
    expectOk(await stand.set(lesson, 'auto'));
    expect(await active(lesson)).toEqual({
      ...{ mark: 'auto', polis: { polisId: FLOW, name: 'Поток' } },
      goal: { projectId: LESSON, name: 'Урок' },
      by: { personId: LEADER, name: 'Анна' },
      at: T0,
    });
    expectOk(await stand.set(lesson, null));
    const outer = {
      ...({ mark: 'sensitive', app: SCHOOL, at: T0 } as const),
      polis: { polisId: COMPANY, name: 'Мастерская' },
    };
    for (const target of [lesson, flow, { goalId: FLOW_DEAL }]) {
      expect(await active(target)).toEqual(outer);
    }
  });

  it('О86: цель передали со своей меткой — с ней; из помеченного полиса без своей — без метки', async () => {
    expectOk(await stand.set(flow));
    expect((await active(lesson))?.goal).toBeUndefined();
    stand.deals.set(LESSON, { name: 'Урок', polisId: NEXT });
    expect(await active(lesson)).toBeUndefined();
    expectOk(await stand.set(lesson, 'sensitive'));
    stand.deals.set(LESSON, { name: 'Урок', polisId: COMPANY });
    expect(await active(lesson)).toMatchObject({
      ...{ mark: 'sensitive', polis: { polisId: COMPANY } },
      goal: { projectId: LESSON },
    });
  });

  it('незнакомое, неверный вход; люди не ответили — метка без имени', async () => {
    const no = testUuid('no');
    expectErr(await stand.get({ polisId: no }), 'POLIS_NOT_FOUND');
    expectErr(await stand.get({ goalId: no }), 'PROJECT_NOT_FOUND');
    expectErr(await stand.get({} as never), 'INPUT_VALIDATION');
    expectOk(await stand.set(flow));
    stand.users.answer(GetUsersByIdsUcDef, () =>
      CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'user' }),
    );
    expect((await active(flow))?.by).toEqual({ personId: LEADER });
  });
});

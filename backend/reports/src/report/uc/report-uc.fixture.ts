import { expect } from 'bun:test';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
  PolisErrors,
  PolisModuleDef,
} from '@polis/domain/polis/contract';
import {
  GetProjectUcDef,
  ProjectErrors,
  ProjectsModuleDef,
} from '@polis/domain/projects/contract';
import { ReportAr, ReportsModuleDef } from '@polis/domain/reports';
import {
  type DomainError,
  type Identified,
  ok,
  type Result,
  SystemCaller,
  Trace,
  UserCaller,
} from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import {
  expectOk,
  StubFacade,
  testAppContext,
  testUuid,
} from 'dmg-core/testing';
import type { ReportsDeps } from '../../reports.module';
import { ReportRepoFake } from '../report.repo.fake';

export const REPORT = testUuid('report');
export const POLIS = testUuid('polis');
export const GOAL = testUuid('goal');
/** Руководит полисом. */
export const LEADER = testUuid('nurbolat');
/** Член полиса. */
export const VERA = testUuid('vera');
/** Участница полиса, не член. */
export const GULNARA = testUuid('gulnara');
/** Была участницей и ушла. */
export const GONE = testUuid('gone');
export const ALIEN = testUuid('alien');
/** Ведёт полис. */
export const SCHOOL = 'open-school';
/** 11 января, утро по UTC. */
export const T0 = Date.UTC(2027, 0, 11, 9);
export const T1 = T0 + 1000;

export const as = (uuid: string) => new UserCaller<Identified>({ uuid });
const from = { module: 'lessons', kind: 'job', name: 'sync' } as const;
/** Приложение само: человека за вызовом нет. */
export const ALONE = new SystemCaller<Identified>(from);
/** Приложение, когда его операцию позвал человек. */
export const behind = (uuid: string) =>
  new SystemCaller<Identified>(from, as(uuid));

/** След запроса из приложения; имя не названо — без подписи. */
export const fromApp = (name?: string) =>
  Trace.fromRequest({
    requestId: crypto.randomUUID(),
    ...(name !== undefined && { channel: { name } }),
  });

type Closed = { readonly at: number; readonly happened?: { at: number } };
type Goal = {
  readonly polisId?: string;
  readonly ownPolisId?: string;
  readonly closed?: Closed;
};
type Act = (report: ReportAr) => Result<unknown, DomainError>;
type Seed = Partial<Parameters<typeof ReportAr.create>[0]> & {
  readonly by?: string | { readonly app: string };
};

/** Полис школы: Нурболат и Вера — члены, Гульнара — участница. */
export class ReportUcStand {
  readonly repo = new ReportRepoFake();
  readonly polis = new StubFacade(PolisModuleDef);
  readonly projects = new StubFacade(ProjectsModuleDef);
  readonly ctx = testAppContext({ at: T0 });
  /** Кто ведёт полис; нет — не назван. */
  ownerApp: string | undefined = SCHOOL;
  polisClosed: Closed | undefined;
  goal: Goal = {};
  readonly module = ReportsModuleDef;
  readonly deps: ReportsDeps = {
    app: this.ctx.app,
    facades: new ModuleFacades([this.polis, this.projects]),
    reportRepo: this.repo,
  };

  constructor() {
    this.polis.answer(GetPolisUcDef, (input) => {
      const polisId = 'polisId' in input ? input.polisId : '';
      if (polisId !== POLIS) return PolisErrors.NOT_FOUND.err({ polisId });
      const { ownerApp, polisClosed } = this;
      return ok({
        ...{ polisId, name: 'Группа', kind: 'group', since: 0, ownerApp },
        ...{ inside: [], leader: { personId: LEADER } },
        members: [LEADER, VERA].map((personId) => ({
          ...{ person: { personId }, since: 0, voice: false },
        })),
        closed: polisClosed && { basis: 'Окончен', ...polisClosed },
      }) as never;
    });
    const came = { at: 1, how: 'added' as const };
    const period = { periodId: testUuid('period'), came };
    const gone = { ...period, gone: { at: 2, how: 'left' } };
    this.polis.answer(
      GetParticipantsUcDef,
      () =>
        ok({
          participants: [
            { person: { personId: GULNARA }, periods: [gone, period] },
            { person: { personId: GONE }, periods: [period, gone] },
          ],
        }) as never,
    );
    this.projects.answer(GetProjectUcDef, ({ projectId }) => {
      if (projectId !== GOAL) return ProjectErrors.NOT_FOUND.err({ projectId });
      const { polisId = POLIS, ...goal } = this.goal;
      return ok({ projectId, polis: { polisId }, ...goal }) as never;
    });
  }

  /** Отчёт, записанный раньше; `acts` — что с ним сделали. */
  seed(
    { by = { app: SCHOOL }, ...said }: Seed = {},
    ...acts: readonly Act[]
  ): ReportAr {
    const input = {
      ...{ uuid: REPORT, polisId: POLIS, day: '2027-01-10' },
      ...{ text: 'Сдала макет', ...said },
    };
    const report = expectOk(ReportAr.create(input, by, T0));
    for (const act of acts) expectOk(act(report));
    this.repo.seed(report.snapshot());
    return report;
  }

  stored() {
    return this.repo.restoredOrThrow(REPORT).snapshot();
  }

  /** Отказ ничего не оставил. */
  expectNothingWritten(): void {
    expect(this.repo.saved).toEqual([]);
    expect(this.ctx.published).toEqual([]);
  }
}

import type { RecordFile } from '@polis/be-app';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  type Acceptors,
  Company,
  GoalTree,
  ListDealStepsUcDef,
  type ProjectAr,
  type ProjectsModuleDef,
} from '@polis/domain/projects';
import { HappenedVo } from '@polis/kernel';
import { type Caller, type Identified, type OutputOf, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import * as v from 'valibot';
import type { ProjectsDeps } from '../../projects.module';
import { acceptorsOf } from '../project-access';

type Input = ParsedInputOf<typeof ListDealStepsUcDef>;
type Started = OutputOf<typeof ListDealStepsUcDef>[number]['started'];
type Loaded = {
  readonly deals: readonly ProjectAr[];
  /** Дела всех полисов: внешняя вложенной бывает и в другом. */
  readonly tree: GoalTree;
};
type Fetched = {
  /** Полис → кто в нём вправе принимать; полиса без вложенных нет. */
  readonly acceptors: ReadonlyMap<string, Acceptors>;
  /** Цели, которые начало приложение: когда. */
  readonly byApp: ReadonlyMap<string, Started>;
};

/** Свой полис дела, а нет его — тот, где цель стоит. */
const managing = (deal: ProjectAr) => deal.ownPolisId ?? deal.polisId;

const isStarted = ({ step }: ProjectAr) =>
  step !== undefined && step !== 'next';

export class ListDealStepsUc extends UseCaseFromDef<
  typeof ListDealStepsUcDef,
  ProjectsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(ListDealStepsUcDef, deps, module);
  }

  protected async load({ polisIds, projectIds }: Input) {
    const all = await this.resolve.projectRepo.findAll();
    const wanted = new Set(projectIds ?? polisIds);
    const deals = all.filter((deal) =>
      wanted.has(projectIds ? deal.uuid : managing(deal)),
    );
    return ok({ deals, tree: new GoalTree(all) });
  }

  protected override async fetch(
    _input: Input,
    { deals, tree }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const nested = deals.filter(({ goalId }) => goalId);
    const acceptors = new Map<string, Acceptors>();
    for (const [polisId, goals] of Map.groupBy(nested, managing)) {
      const polis = await this.call(GetPolisUcDef, { polisId }, caller, trace);
      if (!polis.ok) return polis;
      const named = goals.map((goal) => tree.namedOf(goal)?.personId);
      const found = await acceptorsOf(
        new Company(polis.value),
        polisId,
        named.find((id) => id !== undefined),
        (input) => this.call(GetParticipantsUcDef, input, caller, trace),
      );
      if (!found.ok) return found;
      acceptors.set(polisId, found.value);
    }
    const byApp = await startedByApp(this.resolve.records, nested);
    return ok({ acceptors, byApp });
  }

  protected async execute(
    _input: Input,
    { deals, tree, acceptors, byApp }: Loaded & Fetched,
  ) {
    return ok(
      deals.map((deal) => {
        const { projectId, name, ownPolisId, ...rest } = deal.details();
        const { current, due, managerId, since, happened, closed } = rest;
        const { submission, returned } = deal.nestedDetails() ?? {};
        const polisId = managing(deal);
        const started = deal.started ?? byApp.get(projectId);
        return {
          ...{ projectId, name, polisId },
          ...(deal.goalId && {
            goalId: deal.goalId,
            acceptorIds: [
              ...(acceptors.get(polisId)?.deciding(tree.acceptorOf(deal)) ??
                []),
            ],
          }),
          ...(ownPolisId && { ownPolisId }),
          ...(current && { current }),
          ...(due && { due }),
          ...(managerId && { managerId }),
          since: { at: since, ...(happened && { happened }) },
          ...(started && { started }),
          ...(submission && { submitted: did(submission) }),
          ...(returned && { returned: did(returned) }),
          ...(closed && {
            closed: {
              at: closed.at,
              ...(closed.happened && { happened: closed.happened }),
              ...(closed.by && { by: closed.by }),
              ...(closed.app && { app: closed.app }),
              ...(rest.state === 'stopped' && { stopped: true as const }),
            },
          }),
        };
      }),
    );
  }
}

const did = ({ at, by }: { readonly at: number; readonly by: string }) => ({
  ...{ at, by },
});

/**
 * Начало от приложения лежит только в записи истории: файл читают, когда среди
 * целей есть такие, — один раз на все. Записи нет — с мига заведения.
 */
async function startedByApp(
  records: RecordFile,
  goals: readonly ProjectAr[],
): Promise<ReadonlyMap<string, Started>> {
  const silent = goals.filter((goal) => isStarted(goal) && !goal.started);
  if (silent.length === 0) return new Map();
  const log = await records.all();
  return new Map(
    await Promise.all(
      silent.map(async ({ uuid, createdAt }) => {
        const said = await log.of(uuid);
        const start = said.find(({ kind }) => kind === 'goalStarted');
        const { happened } = v.parse(Start, start ?? {});
        const at = start?.at ?? createdAt;
        return [uuid, { at, ...(happened && { happened }) }] as const;
      }),
    ),
  );
}

const Start = v.object({ happened: v.optional(HappenedVo) });

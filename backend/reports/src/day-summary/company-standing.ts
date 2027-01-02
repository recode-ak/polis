import type { ListDoneWorkUcDef } from '@polis/domain/labor/contract';
import {
  ListDealStepsUcDef,
  ListDealsUcDef,
  ListDealTasksUcDef,
  type ListDoneTasksUcDef,
} from '@polis/domain/projects/contract';
import { NearestMark, type SummaryWindow } from '@polis/domain/reports';
import type { DomainError, Result } from 'dmg-core';
import type { Deal } from '../report/report-entries';
import type { ReportingMarkRepo } from '../reporting-mark/reporting-mark.repo';
import { type Ask, entriesIn, type Sources } from './day-entries';
import { type Polis, placesOf, recordsOf } from './day-places';

/** Кого спрашивает сборка: имён людей ей не нужно. */
export type Neighbours =
  | typeof ListDealsUcDef
  | typeof ListDealStepsUcDef
  | typeof ListDealTasksUcDef
  | typeof ListDoneTasksUcDef
  | typeof ListDoneWorkUcDef;

/** Компания, первой, со всем внутри — и полисы над ней. */
export type Polises = {
  readonly inside: readonly Polis[];
  readonly above: readonly Polis[];
};

/**
 * Из чего складывают день и неделю компании. Отчёты приложений читаются
 * последними: пока спрашивали соседей, о месте могли рассказать.
 */
export async function companyStanding(
  { ask, reportRepo }: Sources<Ask<Neighbours>>,
  { inside, above }: Polises,
  window: SummaryWindow,
) {
  const polisIds = inside.map(({ polisId }) => polisId);
  // Дела — и тех, кто над компанией: метка бывает там.
  const all = [...polisIds, ...above.map(({ polisId }) => polisId)];
  const known = read('Дела', await ask(ListDealsUcDef, { polisIds: all }));
  const own = dealsIn(inside, known);
  const places = placesOf(inside, own);
  const deals = read('Ход дел', await ask(ListDealStepsUcDef, { polisIds }));
  const goalIds = deals.map(({ projectId }) => projectId);
  const tasks = read(
    'Задачи дел',
    await ask(ListDealTasksUcDef, { goalIds, polisIds }),
  );
  const whose = { polisIds, deals: own };
  const entries = read(
    'Записи',
    await entriesIn({ ask, reportRepo }, whose, [window]),
  );
  const records = recordsOf(entries, { places, deals: known }, window);
  return {
    known,
    standing: { places, deals, tasks, records, window },
  };
}

/** Метки, какими их читают последними; `known` — все дела до верхнего полиса. */
export async function marksOver(
  reportingMarkRepo: ReportingMarkRepo,
  { inside, above }: Polises,
  known: readonly Deal[],
): Promise<NearestMark> {
  const marks = await reportingMarkRepo.findAll();
  return new NearestMark([...inside, ...above], known, marks);
}

const dealsIn = (inside: readonly Polis[], deals: readonly Deal[]) => {
  const polisIds = new Set(inside.map(({ polisId }) => polisId));
  return deals.filter(({ polisId }) => polisIds.has(polisId));
};

/** Сосед отказал — прогону дальше идти не с чем. */
export function read<T>(what: string, res: Result<T, DomainError>): T {
  if (res.ok) return res.value;
  const { code } = res.error;
  throw new Error(`${what} не прочесть: ${code}`, { cause: code });
}

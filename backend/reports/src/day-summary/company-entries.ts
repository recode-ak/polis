import type { ListDoneWorkUcDef } from '@polis/domain/labor/contract';
import {
  type ListDealStepsUcDef,
  ListDealsUcDef,
  type ListDealTasksUcDef,
  type ListDoneTasksUcDef,
} from '@polis/domain/projects/contract';
import type { Place } from '@polis/domain/reports';
import type { DomainError, Result } from 'dmg-core';
import type { BareEntry, Deal } from '../report/report-entries';
import { type Ask, entriesIn, type Period, type Sources } from './day-entries';
import { type Polis, placesOf } from './day-places';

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

/** Места компании; дела — и тех, кто над ней: метка бывает там. */
type CompanyPlaces = {
  readonly places: readonly Place[];
  readonly deals: readonly Deal[];
};

export async function companyPlaces(
  ask: Ask<Neighbours>,
  { inside, above }: Polises,
): Promise<CompanyPlaces> {
  const polisIds = [...inside, ...above].map(({ polisId }) => polisId);
  const deals = read('Дела', await ask(ListDealsUcDef, { polisIds }));
  return { deals, places: placesOf(inside, dealsIn(inside, deals)) };
}

/** Они же и записи в них. */
export async function companyEntries(
  { ask, reportRepo }: Sources<Ask<Neighbours>>,
  polises: Polises,
  period: Period,
): Promise<CompanyPlaces & { readonly entries: readonly BareEntry[] }> {
  const { inside } = polises;
  const found = await companyPlaces(ask, polises);
  const about = {
    polisIds: inside.map(({ polisId }) => polisId),
    deals: dealsIn(inside, found.deals),
  };
  const entries = await entriesIn({ ask, reportRepo }, about, [period]);
  return { ...found, entries: read('Записи', entries) };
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

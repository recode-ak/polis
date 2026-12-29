import type { ListDoneWorkUcDef } from '@polis/domain/labor/contract';
import {
  ListDealsUcDef,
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
  | typeof ListDoneTasksUcDef
  | typeof ListDoneWorkUcDef;

/** Компания, первой, со всем внутри — и полисы над ней. */
export type Polises = {
  readonly inside: readonly Polis[];
  readonly above: readonly Polis[];
};

/** Места компании и записи в них; дела — и тех, кто над ней: метка бывает там. */
export type CompanyEntries = {
  readonly places: readonly Place[];
  readonly entries: readonly BareEntry[];
  readonly deals: readonly Deal[];
};

export async function companyEntries(
  { ask, reportRepo }: Sources<Ask<Neighbours>>,
  { inside, above }: Polises,
  period: Period,
): Promise<CompanyEntries> {
  const polisIds = inside.map(({ polisId }) => polisId);
  const line = [...polisIds, ...above.map(({ polisId }) => polisId)];
  const all = read('Дела', await ask(ListDealsUcDef, { polisIds: line }));
  const deals = all.filter(({ polisId }) => polisIds.includes(polisId));
  const about = { polisIds, deals };
  const entries = await entriesIn({ ask, reportRepo }, about, [period]);
  return {
    ...{ deals: all, places: placesOf(inside, deals) },
    entries: read('Записи', entries),
  };
}

/** Сосед отказал — прогону дальше идти не с чем. */
export function read<T>(what: string, res: Result<T, DomainError>): T {
  if (res.ok) return res.value;
  const { code } = res.error;
  throw new Error(`${what} не прочесть: ${code}`, { cause: code });
}

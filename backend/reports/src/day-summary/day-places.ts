import type { ListPolisesUcDef } from '@polis/domain/polis/contract';
import {
  actingDeal,
  type DayRecord,
  dayAt,
  isGeneral,
  momentOfReport,
  type Place,
  placeIdOf,
} from '@polis/domain/reports';
import type { OutputOf } from 'dmg-core';
import type { BareEntry, Deal } from '../report/report-entries';
import type { Period } from './day-entries';

export type Polis = OutputOf<typeof ListPolisesUcDef>[number];

/** Компания и всё внутри неё; вложенная компания собирает свои итоги сама. */
export function polisesOf(company: Polis, all: readonly Polis[]): Polis[] {
  const inside = all.filter(
    ({ parentId, kind }) => parentId === company.polisId && kind !== 'company',
  );
  return [company, ...inside.flatMap((polis) => polisesOf(polis, all))];
}

/** Полис и все над ним, ближний первым; такого нет — пусто. */
export function lineUp(polisId: string, all: readonly Polis[]): Polis[] {
  const polis = all.find((one) => one.polisId === polisId);
  if (!polis) return [];
  return [polis, ...(polis.parentId ? lineUp(polis.parentId, all) : [])];
}

/** Ближайшая компания вверх, считая сам полис; полиса нет — её тоже. */
export const companyOf = (polisId: string, all: readonly Polis[]) =>
  lineUp(polisId, all).find(({ kind }) => kind === 'company');

const kindOf = (kind: string): Place['kind'] =>
  kind === 'company' || kind === 'project' ? kind : 'department';

/** Срок и счёт: вложенные цели; нет их или все остановлены — счёта нет. */
function standingOf(deal: Deal | undefined): Place['standing'] {
  const { due, goals } = deal ?? {};
  const { accepted, total, done = 0 } = goals?.total ? goals : {};
  if (!due && total === undefined) return undefined;
  return { due, accepted, total, ...(done > 0 && { done }) };
}

/**
 * Места компании: её полисы, первой — она сама, и цели в них. Дело со своим
 * полисом — не место: им стал полис, у него результат, срок и счёт дела.
 */
export function placesOf(
  [company, ...inside]: readonly Polis[],
  deals: readonly Deal[],
): Place[] {
  const byId = new Map(deals.map((deal) => [deal.projectId, deal]));
  const byPolis = Map.groupBy(deals, ({ ownPolisId }) => ownPolisId);
  const polisPlace = ({ polisId, name, kind, closed }: Polis): Place => {
    const deal = actingDeal(byPolis.get(polisId) ?? []);
    const { result } = deal ?? {};
    const standing = standingOf(deal);
    const about = { result, standing, closed: closed !== undefined };
    return { polisId, kind: kindOf(kind), name, ...about };
  };
  return [
    ...(company ? [polisPlace(company)] : []),
    ...inside.map((polis) => ({
      ...polisPlace(polis),
      parentId: polis.parentId,
    })),
    ...deals
      .filter(({ ownPolisId }) => !ownPolisId)
      .map((deal): Place => {
        const { projectId, name, result, polisId, goalId, closed } = deal;
        const outer = goalId ? byId.get(goalId) : undefined;
        const parentId = outer?.ownPolisId ?? outer?.projectId ?? polisId;
        const standing = standingOf(deal);
        return {
          ...{ polisId, goalId: projectId, kind: 'goal', name, result },
          ...{ parentId, standing, closed },
        };
      }),
  ];
}

/** Места и дела, из которых они вышли. */
type Standing = {
  readonly places: readonly Place[];
  readonly deals: readonly Deal[];
};

/** Записи промежутка со словами, каждая — у своего места. */
export function recordsOf(
  entries: readonly BareEntry[],
  { places, deals }: Standing,
  { from, to, timeZone }: Period,
): DayRecord[] {
  const byId = new Map(deals.map((deal) => [deal.projectId, deal]));
  const polisOfGoal = new Map(places.map((p) => [p.goalId, p.polisId]));
  // Сперва дни строкой: на месяц отчётов считать миги каждого — секунды.
  const [first = '', last = ''] = [from, to].map((at) => dayAt(at, timeZone));
  const found = entries.flatMap((entry) => {
    const { kind, id, polisId, goalId, day, personId, app } = entry;
    if (kind === 'report' && (day < first || day > last)) return [];
    const { task, work, words } = entry;
    const at =
      kind === 'report' ? momentOfReport(day, entry.at, timeZone) : entry.at;
    // У поручения остаётся его текст: закрыли молча или слова стёрли потом.
    const text = [task && `Поручение: ${task.text}`, words?.text]
      .filter(Boolean)
      .join('. Сделано: ');
    if (!text || at < from || at >= to) return [];
    // Своё дело полиса и цель, что уже не здесь, — записи самого полиса.
    const isHere = goalId !== undefined && polisOfGoal.get(goalId) === polisId;
    const own = byId.get(goalId ?? '')?.ownPolisId === polisId;
    const isGone = goalId && !isHere && !own && app && !personId;
    const record: DayRecord = {
      ...{ kind, id, polisId, goalId: isHere ? goalId : undefined, at },
      ...{ personId, app, text },
      ...{ people: words?.people, minutes: words?.minutes },
      ...{ topic: work?.topic, blocker: work?.blocker },
    };
    return [{ record, goneId: isGone ? goalId : undefined }];
  });
  // Рассказали о самом полисе — сказано и об ушедшей: второй раз не считаем.
  const told = new Set(
    found
      .filter(({ record, goneId }) => !goneId && isGeneral(record))
      .map(({ record }) => placeIdOf(record)),
  );
  const polisIds = new Set(places.map(({ polisId }) => polisId));
  return found.map(({ record, goneId }) => {
    if (!goneId) return record;
    const { name = 'Ушедшая цель', ownPolisId = '' } = byId.get(goneId) ?? {};
    // Цель стала проектом: отчёт о ней — рассказ о нём.
    return polisIds.has(ownPolisId) && !told.has(record.polisId)
      ? { ...record, polisId: ownPolisId }
      : { ...record, gone: name };
  });
}

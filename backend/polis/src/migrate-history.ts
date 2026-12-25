/**
 * Разовый перенос истории: записи компании — действиями нового агрегата. Зовёт
 * `scripts/migrate-history.ts`, удалить вместе с ним.
 */
import { PolisAr, type PolisEvents } from '@polis/domain/polis';
import type * as v from 'valibot';

type Events = typeof PolisEvents;
/** Прежняя запись полями события; автор — всегда человек. */
type Said = {
  [K in keyof Events]: { readonly kind: K; readonly by: string } & Omit<
    v.InferOutput<Events[K]['payload']>,
    'was'
  >;
}[keyof Events];

/** Запись, как она лежит: имена двух полей и редакции основания — свои. */
type StoredRecord = {
  readonly kind: string;
  readonly no: number;
  readonly at: number;
  readonly by: string;
  readonly text?: string;
  readonly basis?: string;
  readonly previousBasis?: readonly { text: string; correctedAt: number }[];
};
export type StoredPolis = {
  readonly uuid: string;
  readonly records: readonly StoredRecord[];
};

/** Дни, где время не идёт назад: сортировка по ним не меняет порядок своих. */
export function steady(days: readonly number[]): number[] {
  let last = 0;
  return days.map((day) => {
    last = Math.max(last, day);
    return last;
  });
}

/** Запись полями события, основание — первой редакции. */
function asEvent(record: StoredRecord): Said {
  const { text, previousBasis, ...said } = record;
  const { kind, by } = record;
  return {
    ...said,
    ...(previousBasis?.[0] && { basis: previousBasis[0].text }),
    ...((kind === 'registered' || kind === 'left') && { personId: by }),
    ...(kind === 'described' && { description: text }),
    ...(kind === 'voicePath' && { voicePath: text }),
  } as unknown as Said;
}

function repeat(polis: PolisAr, said: Said) {
  const { by, at } = said;
  switch (said.kind) {
    case 'renamed':
      return polis.rename(said.name, by, at);
    case 'described':
      return polis.describe(said.description, by, at);
    case 'voicePath':
      return polis.setVoicePath(said.voicePath, by, at);
    case 'accepted':
      return polis.accept(said, by, at);
    case 'voiceGranted':
      return polis.grantVoice(said, by, at);
    case 'voiceRevoked':
      return polis.revokeVoice(said, by, at);
    case 'excluded':
      return polis.exclude(said, by, at);
    case 'left':
      return polis.leave(said.basis, by, at);
    case 'organizerAdded':
      return polis.addOrganizer(said, by, at);
    case 'organizerRemoved':
      return polis.removeOrganizer(said, by, at);
    case 'leaderChanged':
      return polis.changeLeader(said, by, at);
    default:
      throw new Error(`запись ${said.no}: незнакомый вид ${said.kind}`);
  }
}

/**
 * Исправления оснований всех записей по дням: номеров у них не было, поэтому
 * они встают после записей.
 */
const correctionsOf = (records: readonly StoredRecord[]) =>
  records
    .flatMap(({ no: record, by, basis = '', previousBasis = [] }) => {
      const days = steady(previousBasis.map((edition) => edition.correctedAt));
      return previousBasis.map(({ text: was, correctedAt: at }, i) => {
        const next = previousBasis[i + 1]?.text ?? basis;
        return { record, by, at, was, basis: next, sortAt: days[i] ?? at };
      });
    })
    .sort((a, b) => a.sortAt - b.sortAt);

/** Компания, её события и записи, с которыми их сверять; отказ — исключение. */
export function replayPolis({ uuid, records }: StoredPolis) {
  const said = records.map(asEvent);
  const [first, ...rest] = said;
  if (first?.kind !== 'registered') throw new Error('нет регистрации');
  const { name, by: leaderId, at } = first;
  const created = PolisAr.create({ uuid, name, leaderId }, at);
  if (!created.ok) throw new Error('не завелась');
  const polis = created.value;
  for (const record of rest) {
    const res = repeat(polis, record);
    if (!res.ok) {
      const { no, kind } = record;
      throw new Error(`запись ${no}, ${kind}: отказ ${res.error.code}`);
    }
  }
  const corrections = correctionsOf(records);
  for (const fix of corrections) {
    const res = polis.correctBasis(fix, fix.by, fix.at);
    if (res.ok) continue;
    throw new Error(`исправление записи ${fix.record}: ${res.error.code}`);
  }
  const events = polis.pullEvents();
  return { ar: polis, said, events, corrections: corrections.length };
}

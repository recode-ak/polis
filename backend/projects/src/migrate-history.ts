/**
 * Разовый перенос истории: записи проекта — действиями нового агрегата. Зовёт
 * `scripts/migrate-history.ts`, удалить вместе с ним.
 */
import { ProjectAr, type ProjectEvents } from '@polis/domain/projects';
import { RecordWords } from '@polis/kernel';
import type * as v from 'valibot';

type Events = typeof ProjectEvents;
/** Прежняя запись: поля события, кроме `was`; автор — всегда человек. */
type Said = {
  [K in keyof Events]: { readonly kind: K; readonly by: string } & Omit<
    v.InferOutput<Events[K]['payload']>,
    'was'
  >;
}[keyof Events];

export type StoredProject = {
  readonly uuid: string;
  readonly polisId: string;
  readonly records: readonly Said[];
};

/** Части деления — записи сразу за ним: их выпустит само деление. */
function partsOf(stage: number, after: readonly Said[]) {
  const parts = [];
  for (const said of after) {
    if (said.kind !== 'stageAdded' || said.splitFrom !== stage) break;
    const { name, result, check } = said;
    parts.push({ name, result, check });
  }
  return parts;
}

/** Действие, которое оставило запись `records[i]`. */
function repeat(project: ProjectAr, records: readonly Said[], i: number) {
  const said = records[i] as Said;
  const { by, at } = said;
  switch (said.kind) {
    case 'changed':
      return project.changeDetails(said, by, at);
    case 'managerAssigned':
      return project.assignManager(said, by, at);
    case 'stageAdded': {
      const { name, result, check, due, before } = said;
      return project.addStage({ name, result, check, due, before }, by, at);
    }
    case 'stageChanged':
      return project.changeStage(said, by, at);
    case 'stageDueMoved':
      return project.moveStageDue(said, by, at);
    case 'stageSplit': {
      const parts = partsOf(said.stage, records.slice(i + 1));
      return project.splitStage({ ...said, parts }, by, at);
    }
    case 'stageRemoved':
      return project.removeStage(said, by, at);
    case 'stageStarted':
      return project.startStage(said.stage, by, at);
    case 'stageSubmitted':
      return project.submitStage(said, by, at);
    case 'stageAccepted': {
      const basis = said.customer === undefined ? 'own' : 'customer';
      return project.acceptStage({ ...said, basis }, by, at);
    }
    case 'stageReturned':
      return project.returnStage(said, by, at);
    case 'completed':
      return project.complete(by, at);
    case 'stopped':
      return project.stop(said.reason, by, at);
    case 'wordsCorrected': {
      const words = new RecordWords(records.slice(0, i));
      const was = words.find(said.record, said.field)?.text;
      return project.correctWords({ ...said, was }, by, at);
    }
    default:
      throw new Error(`запись ${said.no}: незнакомый вид ${said.kind}`);
  }
}

/** Проект, его события и записи, с которыми их сверять; отказ — исключение. */
export function replayProject({ uuid, polisId, records }: StoredProject) {
  const [first] = records;
  if (first?.kind !== 'created') throw new Error('нет записи о заведении');
  const { name, result, managerId, customer, due, by, at } = first;
  const input = { uuid, polisId, name, result, managerId, customer, due };
  const created = ProjectAr.create(input, by, at);
  if (!created.ok) throw new Error('не завёлся');
  const project = created.value;
  for (let i = 1; i < records.length; i++) {
    const { no, kind } = records[i] as Said;
    const res = repeat(project, records, i);
    if (!res.ok) throw new Error(`запись ${no}, ${kind}: ${res.error.code}`);
    if (kind === 'stageSplit') i += (res.value as number[]).length;
  }
  return { ar: project, said: records, events: project.pullEvents() };
}

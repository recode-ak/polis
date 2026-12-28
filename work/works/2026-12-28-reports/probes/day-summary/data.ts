import type { ListReportsUcDef } from '@polis/domain/reports/contract';
import { GuestCaller, type OutputOf, Trace } from 'dmg-core';
import { App } from '../../../../../runners/assembly/src/index';
import type { CompanyDays, DayRecord, Place } from './compose';
import { dayAt, momentOfReport, type SummaryTime } from './window';

type Entry = OutputOf<typeof ListReportsUcDef>['entries'][number];
type Polis = {
  readonly polisId: string;
  readonly name: string;
  readonly kind: string;
  readonly parentId?: string;
};
type Listed = {
  readonly projectId: string;
  readonly name: string;
  readonly ownPolisId?: string;
};
const KINDS = ['company', 'department', 'project'] as const;

/**
 * Компания из каталога данных, открытыми чтениями, как гость. Только копия:
 * приложение, открывая каталог, пишет в нём журнал операций и таблицы.
 */
export async function companyDays(
  dataDir: string,
  company: string,
  from: number,
  to: number,
  time: SummaryTime,
): Promise<CompanyDays> {
  const app = new App({ mode: 'test', dataDir, users: { people: [] } });
  await app.checkData();
  const read = async <T>(path: string, input: object): Promise<T> => {
    const [module = '', uc = ''] = path.split('.');
    const trace = Trace.fromRequest({ requestId: crypto.randomUUID() });
    const by = new GuestCaller();
    const res = await app.dispatchByName(module, { uc, input }, by, trace);
    if (!res.ok) throw new Error(`${path}: ${JSON.stringify(res.error)}`);
    return res.value as T;
  };

  const polises = await read<Polis[]>('polis.listPolises', {});
  const root = polises.find(
    ({ polisId, name, kind }) =>
      kind === 'company' && [polisId, name].includes(company),
  );
  if (!root) throw new Error('Такой компании в этом каталоге нет');
  const inside = (parent: Polis): Polis[] => [
    parent,
    ...polises
      .filter((p) => p.parentId === parent.polisId && p.kind !== 'company')
      .flatMap(inside),
  ];
  const { timeZone } = time;
  const days = {
    from: dayAt(from, timeZone, -1),
    to: dayAt(to, timeZone),
    timeZone,
  };
  const places: Place[] = [];
  const records: DayRecord[] = [];
  const names = new Set<string>();
  for (const { polisId, name, kind, parentId } of inside(root)) {
    const level = KINDS.find((known) => known === kind) ?? 'department';
    const above = polisId === root.polisId ? undefined : parentId;
    places.push({ id: polisId, kind: level, name, parentId: above });
    const listed = await read<Listed[]>('projects.listProjects', { polisId });
    const goals = listed.filter(({ ownPolisId }) => !ownPolisId);
    for (const { projectId: id, name } of goals) {
      places.push({ id, kind: 'goal', name, parentId: polisId });
    }
    const goalIds = new Set(goals.map(({ projectId }) => projectId));
    const input = { polisId, ...days };
    const answer = await read<{ entries: Entry[] }>(
      'reports.listReports',
      input,
    );
    for (const entry of answer.entries) {
      const { goal, person, words } = entry;
      for (const known of [
        person,
        ...(words?.people ?? []).map((p) => p.person),
      ])
        if (known?.name) names.add(known.name);
      // Своё дело полиса и переданная цель — записи самого полиса.
      const placeId =
        goal && goalIds.has(goal.projectId) ? goal.projectId : polisId;
      const record = recordOf(entry, placeId, timeZone);
      if (record) records.push(record);
    }
  }
  return {
    ...{ company: root.name, places, names: [...names] },
    records: records.filter(({ at }) => at >= from && at < to),
  };
}

/**
 * Слова стёрты или запись скрыта — пересказывать нечего; у поручения остаётся
 * его текст, закрыли его молча или слова стёрли потом.
 */
function recordOf(
  { kind, id, day, at, person, app, task, work, words }: Entry,
  placeId: string,
  timeZone: string,
): DayRecord | undefined {
  const text = [task && `Поручение: ${task.text}`, words?.text]
    .filter(Boolean)
    .join('. Сделано: ');
  if (!text) return undefined;
  return {
    ...{ kind, id, placeId, app, text },
    at: kind === 'report' ? momentOfReport(day, at, timeZone) : at,
    personId: person?.personId,
    people: words?.people?.map(({ person, text }) => ({
      ...{ personId: person.personId, text },
    })),
    ...{ topic: work?.topic, blocker: work?.blocker },
  };
}

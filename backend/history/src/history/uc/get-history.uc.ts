import {
  GetHistoryUcDef,
  HistoryAr,
  HistoryErrors,
  type HistoryList,
  type HistoryModuleDef,
} from '@polis/domain/history';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import {
  type ObjectRecord,
  PeopleAnswer,
  type PeopleNames,
} from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { HistoryDeps } from '../../history.module';

type Input = ParsedInputOf<typeof GetHistoryUcDef>;
type Loaded = { readonly history: HistoryAr };
type Fetched = { readonly names: PeopleNames };
type RecordsOf<O> = Extract<HistoryList, { object: O }>['records'];

/** Кто записал; записало приложение — человека нет, имя в самой записи. */
const authorOf = ({ by }: Pick<ObjectRecord, 'by'>, names: PeopleNames) =>
  by === undefined ? undefined : names.person(by);

/** Человек или никого. */
const personOf = (id: string | null, names: PeopleNames) =>
  id === null ? null : names.person(id);

/** Записи компании: вместо uuid — люди. */
const ofPolis = (records: RecordsOf<'polis'>, names: PeopleNames) =>
  records.map((record) => {
    const by = authorOf(record, names);
    if (record.kind === 'leaderChanged') {
      const { personId, previousLeaderId, ...changed } = record;
      const person = names.person(personId);
      const previousLeader = names.person(previousLeaderId);
      return { ...changed, by, person, previousLeader };
    }
    if ('personId' in record) {
      const { personId, ...said } = record;
      return { ...said, by, person: names.person(personId) };
    }
    return { ...record, by };
  });

/** Записи проекта — так же. */
const ofProject = (records: RecordsOf<'project'>, names: PeopleNames) =>
  records.map((record) => {
    const by = authorOf(record, names);
    switch (record.kind) {
      case 'created': {
        const { managerId, ...created } = record;
        return { ...created, by, manager: names.person(managerId) };
      }
      case 'managerAssigned': {
        const { managerId, ...assigned } = record;
        const was = { manager: names.person(record.was.managerId) };
        return { ...assigned, by, manager: names.person(managerId), was };
      }
      case 'acceptorAssigned': {
        const { acceptorId, ...assigned } = record;
        const was = { acceptor: personOf(record.was.acceptorId, names) };
        return { ...assigned, by, acceptor: personOf(acceptorId, names), was };
      }
      case 'changed': {
        const { was, ...changed } = record;
        const { acceptorId, ...before } = was;
        if (acceptorId === undefined) return { ...changed, by, was: before };
        const { acceptorId: acceptor, ...moved } = changed;
        const left = { ...before, acceptor: names.person(acceptorId) };
        return { ...moved, by, acceptor, was: left };
      }
      case 'ownPolisGiven': {
        const { managerId, acceptorId: acceptor, was, ...given } = record;
        const { managerId: led, acceptorId: left, ...place } = was;
        const before = { ...place, manager: names.person(led) };
        const said = { ...given, by, manager: names.person(managerId) };
        if (left === undefined) return { ...said, was: before };
        const accepted = { ...before, acceptor: names.person(left) };
        return { ...said, acceptor, was: accepted };
      }
      default:
        return { ...record, by };
    }
  });

/** Люди задачи: исполнитель или список; чего запись не говорит, того и нет. */
const taskPeople = (
  said: {
    readonly assigneeId?: string | undefined;
    readonly personIds?: readonly string[] | undefined;
  },
  names: PeopleNames,
) => ({
  ...(said.assigneeId && { assignee: names.person(said.assigneeId) }),
  ...(said.personIds && {
    people: said.personIds.map((id) => names.person(id)),
  }),
});

/** Записи задачи — так же. */
const ofTask = (records: RecordsOf<'task'>, names: PeopleNames) =>
  records.map((record) => {
    const by = authorOf(record, names);
    switch (record.kind) {
      case 'created': {
        const { assigneeId, personIds, ...created } = record;
        const people = taskPeople({ assigneeId, personIds }, names);
        return { ...created, by, ...people };
      }
      case 'appOpened': {
        const { personIds, ...opened } = record;
        const people = personIds.map((id) => names.person(id));
        return { ...opened, by, people };
      }
      case 'appChanged': {
        const { personIds, was, ...changed } = record;
        const { personIds: called, ...before } = was;
        const left = { ...before, ...taskPeople({ personIds: called }, names) };
        const people = taskPeople({ personIds }, names);
        return { ...changed, by, ...people, was: left };
      }
      case 'assigned': {
        const { assigneeId, personIds, was, ...assigned } = record;
        const people = taskPeople({ assigneeId, personIds }, names);
        return { ...assigned, by, ...people, was: taskPeople(was, names) };
      }
      default:
        return { ...record, by };
    }
  });

export class GetHistoryUc extends UseCaseFromDef<
  typeof GetHistoryUcDef,
  HistoryDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: HistoryDeps, module: typeof HistoryModuleDef) {
    super(GetHistoryUcDef, deps, module);
  }

  protected async load({ objectId }: Input) {
    const [first, ...rest] = await this.resolve.records.of(objectId);
    return first
      ? ok({ history: HistoryAr.restore(objectId, [first, ...rest]) })
      : HistoryErrors.NOT_FOUND.err({ objectId });
  }

  protected override async fetch(
    _input: Input,
    { history }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const userIds = [...history.peopleIds()];
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    return PeopleAnswer.names(res);
  }

  protected async execute(
    { personId, since }: Input,
    { history, names }: Loaded & Fetched,
  ) {
    const shown = history.list({ personId, since });
    switch (shown.object) {
      case 'polis':
        return ok({
          object: shown.object,
          records: ofPolis(shown.records, names),
        });
      case 'project':
        return ok({
          object: shown.object,
          records: ofProject(shown.records, names),
        });
      case 'task':
        return ok({
          object: shown.object,
          records: ofTask(shown.records, names),
        });
    }
  }
}

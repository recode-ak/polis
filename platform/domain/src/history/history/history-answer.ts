import { PersonVo, wordsVo } from '@polis/kernel';
import * as v from 'valibot';
import { PolisEvents } from '../../polis/contract';
import {
  PastStagesEvents,
  ProjectEvents,
  TaskEvents,
} from '../../projects/contract';
import { kindVo, type RecordedEvent } from './history.state';

const person = (label: string) => v.pipe(PersonVo, v.description(label));

/** То, чего в записи может не быть. */
const ifSaid = <S extends v.GenericSchema>(said: S, label: string) =>
  v.pipe(v.optional(said), v.description(label));

const was = <E extends v.ObjectEntries>(entries: E) =>
  v.pipe(v.object(entries), v.description('Что было до этой записи'));

/** Поля события, где лежит uuid человека: в ответе вместо них — человек. */
const PEOPLE = [
  ...(['by', 'personId', 'previousLeaderId'] as const),
  ...(['managerId', 'acceptorId', 'assigneeId', 'personIds'] as const),
] as const;
type PeopleField = (typeof PEOPLE)[number];

/**
 * Запись одного вида: поля события, вместо uuid — люди; `shown` — то, что
 * читатель видит иначе: люди, слова с редакциями.
 */
function record<
  const K extends string,
  D extends RecordedEvent,
  const S extends v.ObjectEntries,
>(kind: K, { label, payload }: D, shown: S) {
  const kept = Object.entries(payload.entries).filter(
    ([field]) => !PEOPLE.some((known) => known === field),
  );
  return v.object({
    kind: kindVo(kind, label),
    // Какие поля остались, `Object.entries` не помнит.
    ...(Object.fromEntries(kept) as Omit<
      D['payload']['entries'],
      PeopleField | keyof S
    >),
    by: ifSaid(
      PersonVo,
      'Кто записал; нет — записало приложение, его называет app',
    ),
    ...shown,
  });
}

const about = person('О ком запись');
const basis = wordsVo(PolisEvents.accepted.payload.entries.basis, 'Основание');

/** Записи компании. */
const PolisRecordVo = v.variant('kind', [
  record('registered', PolisEvents.registered, {
    person: person('Первый руководитель'),
    basis: ifSaid(
      basis,
      'Зачем заведён; нет — запись прежняя, причину не называли',
    ),
  }),
  record('described', PolisEvents.described, {}),
  record('voicePath', PolisEvents.voicePath, {}),
  record('renamed', PolisEvents.renamed, {}),
  record('accepted', PolisEvents.accepted, { person: about, basis }),
  record('voiceGranted', PolisEvents.voiceGranted, { person: about, basis }),
  record('voiceRevoked', PolisEvents.voiceRevoked, { person: about, basis }),
  record('excluded', PolisEvents.excluded, { person: about, basis }),
  record('left', PolisEvents.left, {
    person: person('Кто вышел, он же автор'),
    basis: ifSaid(basis, 'Причина; нет — вышел, не назвав её'),
  }),
  record('organizerAdded', PolisEvents.organizerAdded, {
    person: about,
    basis,
  }),
  record('entered', PolisEvents.entered, {
    person: person('Кто вошёл, он же автор'),
    basis,
  }),
  record('organizerRemoved', PolisEvents.organizerRemoved, {
    person: about,
    basis,
  }),
  record('leaderChanged', PolisEvents.leaderChanged, {
    person: person('Новый руководитель'),
    previousLeader: person('Кто руководил до смены'),
    basis: wordsVo(
      PolisEvents.leaderChanged.payload.entries.basis,
      'Причина смены руководителя; бывает в несколько строк',
    ),
  }),
  record('ownerAppSet', PolisEvents.ownerAppSet, { basis }),
  record('kindChanged', PolisEvents.kindChanged, { basis }),
  record('enrollmentOpened', PolisEvents.enrollmentOpened, {}),
  record('enrollmentClosed', PolisEvents.enrollmentClosed, {}),
  record('participantJoined', PolisEvents.participantJoined, {
    person: person('Кто вступил, он же автор'),
  }),
  record('participantAdded', PolisEvents.participantAdded, {
    person: about,
    basis: ifSaid(basis, 'Причина; нет — не назвали'),
  }),
  record('participantLeft', PolisEvents.participantLeft, {
    person: person('Кто ушёл, он же автор'),
    basis: ifSaid(basis, 'Причина; нет — ушёл, не назвав её'),
  }),
  record('participationEnded', PolisEvents.participationEnded, {
    person: about,
    basis: ifSaid(basis, 'Причина; нет — период перенесли без неё'),
  }),
  record('outcomeSet', PolisEvents.outcomeSet, {
    person: about,
    basis: ifSaid(basis, 'Причина; нет — не назвали'),
  }),
  record('closed', PolisEvents.closed, { basis }),
  record('moved', PolisEvents.moved, { person: about, basis }),
  record('wordsCorrected', PolisEvents.wordsCorrected, {}),
]);

const reason = wordsVo(ProjectEvents.stopped.payload.entries.reason, 'Причина');
/** У правок проекта, стадии и срока её может не быть. */
const changeReason = ifSaid(reason, 'Причина; нет — причину не назвали');
/** Что было до правки или передачи; о принимающем — человек, а не uuid. */
const { acceptorId: _, ...changedWas } =
  ProjectEvents.changed.payload.entries.was.entries;
const { ready, where } = PastStagesEvents.stageSubmitted.payload.entries;

/** Записи проекта. */
const ProjectRecordVo = v.variant('kind', [
  record('created', ProjectEvents.created, {
    manager: person('Кого поставили вести проект'),
  }),
  record('changed', ProjectEvents.changed, {
    reason: changeReason,
    acceptor: ifSaid(
      v.null(),
      'null — передача сняла принимающего; нет поля — о нём запись не говорит',
    ),
    was: was({
      ...changedWas,
      acceptor: ifSaid(PersonVo, 'Кто принимал до передачи и не остался'),
    }),
  }),
  record('managerAssigned', ProjectEvents.managerAssigned, {
    manager: person('Кто теперь ведёт проект'),
    reason,
    was: was({ manager: person('Кто вёл проект раньше') }),
  }),
  record('ownPolisGiven', ProjectEvents.ownPolisGiven, {
    manager: person('Руководитель полиса на тот день: он ведёт проект'),
    acceptor: ifSaid(
      v.null(),
      'null — принимающий снят; нет поля — о нём запись не говорит',
    ),
    reason,
    was: was({
      manager: person('Кто вёл цель'),
      acceptor: ifSaid(PersonVo, 'Кто принимал и не остался'),
      current: ProjectEvents.ownPolisGiven.payload.entries.was.entries.current,
    }),
  }),
  record('acceptorAssigned', ProjectEvents.acceptorAssigned, {
    acceptor: v.pipe(
      v.nullable(PersonVo),
      v.description('Кто теперь принимает; null — сняли'),
    ),
    reason,
    was: was({
      acceptor: v.pipe(
        v.nullable(PersonVo),
        v.description('Кто принимал раньше; null — не был назван'),
      ),
    }),
  }),
  record('stageAdded', PastStagesEvents.stageAdded, {}),
  record('stageChanged', PastStagesEvents.stageChanged, {
    reason: changeReason,
  }),
  record('stageDueMoved', PastStagesEvents.stageDueMoved, {
    reason: changeReason,
  }),
  record('stageSplit', PastStagesEvents.stageSplit, { reason }),
  record('stageRemoved', PastStagesEvents.stageRemoved, { reason }),
  record('stageStarted', PastStagesEvents.stageStarted, {}),
  record('stageSubmitted', PastStagesEvents.stageSubmitted, {
    ready: wordsVo(ready, 'Что готово'),
    where: wordsVo(where, 'Где посмотреть'),
  }),
  record('stageAccepted', PastStagesEvents.stageAccepted, {
    words: wordsVo(
      PastStagesEvents.stageAccepted.payload.entries.words,
      'Слова приёмки',
    ),
  }),
  record('stageReturned', PastStagesEvents.stageReturned, {
    words: wordsVo(
      PastStagesEvents.stageReturned.payload.entries.words,
      'Что доделать',
    ),
  }),
  record('goalStarted', ProjectEvents.goalStarted, {}),
  record('goalSubmitted', ProjectEvents.goalSubmitted, {
    ready: wordsVo(ready, 'Что готово'),
    where: wordsVo(where, 'Где посмотреть'),
  }),
  record('goalReturned', ProjectEvents.goalReturned, {
    words: wordsVo(
      ProjectEvents.goalReturned.payload.entries.words,
      'Что доделать',
    ),
  }),
  record('completed', ProjectEvents.completed, {
    words: ifSaid(
      wordsVo(
        ProjectEvents.completed.payload.entries.words.wrapped,
        'Что приняли',
      ),
      'Что приняли, закрывая выполненным; нет — не назвали',
    ),
  }),
  record('stopped', ProjectEvents.stopped, { reason }),
  record('wordsCorrected', ProjectEvents.wordsCorrected, {}),
]);

const taskReason = wordsVo(
  TaskEvents.cancelled.payload.entries.reason,
  'Причина',
);

/** Что приложение меняло в своей задаче; людей читатель видит по именам. */
const { personIds: _personIds, ...restated } =
  TaskEvents.appChanged.payload.entries.was.entries;
const calledPeople = ifSaid(
  v.array(PersonVo),
  'Кого зовёт приложение; нет — не меняли',
);

/** Записи задачи. */
const TaskRecordVo = v.variant('kind', [
  record('created', TaskEvents.created, {
    assignee: ifSaid(
      PersonVo,
      'Кого назначили исполнителем; нет — назван список',
    ),
    people: ifSaid(
      v.array(PersonVo),
      'Список, из которого берут; нет — назначен исполнитель',
    ),
  }),
  record('taken', TaskEvents.taken, {}),
  record('assigned', TaskEvents.assigned, {
    assignee: ifSaid(
      PersonVo,
      'Кого назначили исполнителем; нет — назван список',
    ),
    people: ifSaid(
      v.array(PersonVo),
      'Новый список, из которого берут; нет — назначен исполнитель',
    ),
    reason: taskReason,
    was: was({
      assignee: ifSaid(PersonVo, 'Кто делал; нет — никто не взял'),
      people: ifSaid(
        v.array(PersonVo),
        'Кто из прежнего списка не отказался; нет — списка не было',
      ),
    }),
  }),
  record('changed', TaskEvents.changed, {}),
  record('moved', TaskEvents.moved, {}),
  record('completed', TaskEvents.completed, {}),
  record('declined', TaskEvents.declined, { reason: taskReason }),
  record('cancelled', TaskEvents.cancelled, { reason: taskReason }),
  record('became', TaskEvents.became, {}),
  record('appOpened', TaskEvents.appOpened, {
    people: v.pipe(v.array(PersonVo), v.description('Кого зовёт приложение')),
  }),
  record('appChanged', TaskEvents.appChanged, {
    people: calledPeople,
    was: was({ ...restated, people: calledPeople }),
  }),
  record('appClosed', TaskEvents.appClosed, {}),
]);

const inOrder = 'Записи по порядку; номера — из полной истории';

/** История в ответе: какие бывают записи, говорит `object`. */
export const HistoryAnswer = v.variant('object', [
  v.object({
    object: v.pipe(v.literal('polis'), v.description('История компании')),
    records: v.pipe(v.array(PolisRecordVo), v.description(inOrder)),
  }),
  v.object({
    object: v.pipe(v.literal('project'), v.description('История проекта')),
    records: v.pipe(v.array(ProjectRecordVo), v.description(inOrder)),
  }),
  v.object({
    object: v.pipe(v.literal('task'), v.description('История задачи')),
    records: v.pipe(v.array(TaskRecordVo), v.description(inOrder)),
  }),
]);

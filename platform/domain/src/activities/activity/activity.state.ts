import { actionInput, TextFields, TextLimits } from '@polis/kernel';
import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';

/** Больше людей в списке одного мероприятия не бывает. */
export const PEOPLE_MAX = 500;
/** Столько людей называют за один вызов. */
export const PEOPLE_AT_ONCE = 100;

type Text = (label: string) => v.GenericSchema<string>;

/** Вход короче хранимого: записанное раньше читается и после смены предела. */
const line: Text = (label) => TextLimits.line(TextFields.line(label));
const block: Text = (label) => TextLimits.block(TextFields.block(label));

/** Метка: код и подпись. */
const markOf = (text: Text, label: string) =>
  v.pipe(
    v.strictObject({
      code: text('Код: по нему узнаёт приложение'),
      label: text('Подпись: её видят люди'),
    }),
    v.description(label),
  );

const AboutVo = v.pipe(
  v.strictObject({
    kind: F.picklist(
      ['project', 'task'],
      'Что за дело: проект и цель — project, задача — task',
    ),
    id: F.uuid('дела'),
  }),
  v.description('Дело, которому принадлежит мероприятие; потом не меняется'),
);

const roleOf = (text: Text) => markOf(text, 'В какой роли его зовут');
const answerOf = (text: Text) =>
  F.sensitive(markOf(text, 'С каким ответом сделал; слова даёт приложение'));

const personId = F.sensitive(F.uuid('человека'));

const OutcomeVo = F.picklist(
  ['done', 'failed', 'cancelled'],
  'Чем кончилось: завершено, не состоялось, отменено',
);

const reasonOf = (text: Text) =>
  v.pipe(
    v.optional(F.sensitive(text('Почему так кончилось'))),
    v.description('Почему так кончилось: увидят все; нет — не сказано'),
  );

const textOf = (text: Text) =>
  v.pipe(
    v.optional(F.sensitive(text('Описание'))),
    v.description('Описание; нет — хватило названия'),
  );

const linkOf = (text: Text) =>
  v.pipe(
    v.optional(text('Ссылка')),
    v.description('Ссылка на то, о чём речь; polis её не проверяет; нет — без'),
  );

/** Кто сделал; человека за вызовом не было — само приложение. */
const byOf = (what: string) =>
  v.pipe(
    v.optional(F.uuid('человека')),
    v.description(`${what}; нет — приложение`),
  );

export const ClosedVo = v.strictObject({
  outcome: OutcomeVo,
  at: F.timestamp('конца'),
  by: byOf('Кто закончил'),
  reason: reasonOf(TextFields.block),
});

/** `absent` человек ставит себе сам — `sayAbsent`; прочие — `markActivity`. */
const MARKS = ['taken', 'done', 'again', 'declined', 'absent'] as const;

export const MarkVo = v.strictObject({
  state: F.picklist(
    MARKS,
    'Взял, сделал, просят снова, отказался, «меня не было»',
  ),
  answer: v.pipe(
    v.optional(answerOf(TextFields.line)),
    v.description('С каким ответом сделал; нет — не назван или не done'),
  ),
  at: F.timestamp('отметки: когда это случилось, а не когда записали'),
  by: byOf('Кто поставил'),
});

/** Что в мероприятии правят. */
const EditedEntries = {
  title: TextFields.line('Название'),
  text: textOf(TextFields.block),
  dueAt: v.pipe(
    v.optional(F.timestamp('дня, до которого ждут')),
    v.description(
      'До какого дня ждут; polis по нему ничего не закрывает; нет — без срока',
    ),
  ),
};

const PreviousVo = v.strictObject({
  ...EditedEntries,
  until: F.timestamp('правки: до этого мига было так'),
  by: byOf('Кто правил'),
});

export const ActivityFields = {
  activityId: F.uuid('мероприятия'),
  app: F.string('Приложение, которое завело мероприятие'),
  about: AboutVo,
  polisId: v.pipe(
    F.uuid('полиса'),
    v.description(
      'Полис дела в день заведения; переехало дело — остаётся прежним',
    ),
  ),
  kind: TextFields.line('Вид; какие бывают, решает приложение'),
  ...EditedEntries,
  link: linkOf(TextFields.line),
  refs: v.pipe(
    v.optional(v.record(v.string(), v.string())),
    v.description(
      'Что приложение хочет найти потом: имя — значение; polis их не читает; нет — ничего',
    ),
  ),
  openedAt: F.timestamp('заведения'),
  openedBy: byOf('Кто завёл'),
  personId,
  role: roleOf(TextFields.line),
  answer: MarkVo.entries.answer,
  marks: v.pipe(
    v.array(MarkVo),
    v.description('Все отметки человека, в порядке записи'),
  ),
  invitedAt: F.timestamp('приглашения'),
  invitedBy: byOf('Кто позвал'),
  previous: v.pipe(
    v.optional(v.array(PreviousVo)),
    v.description(
      'Какими были название, описание и день до каждой правки, все три, по порядку; нет — не правили',
    ),
  ),
  outcome: OutcomeVo,
  closed: v.pipe(
    v.optional(ClosedVo),
    v.description('Чем и когда кончилось; нет — открыто'),
  ),
};

/** Где человек сейчас. */
export const PersonStateVo = F.picklist(
  ['invited', ...MARKS],
  'Где он сейчас: зовут, взял, сделал, просят снова, отказался, «меня не было»',
);

/** Человек в ответах: состояние выведено из его отметок. */
export const PersonView = v.object({
  personId,
  as: ActivityFields.role,
  invitedAt: v.pipe(
    v.optional(ActivityFields.invitedAt),
    v.description('Когда позвали; нет — пришёл сам'),
  ),
  invitedBy: ActivityFields.invitedBy,
  state: PersonStateVo,
  since: F.timestamp('последней отметки, а нет её — приглашения'),
  answer: v.pipe(
    v.optional(answerOf(TextFields.line)),
    v.description('Нынешний ответ; есть только у done'),
  ),
  marks: ActivityFields.marks,
});

/** Мероприятие в ответах, целиком. */
export const ActivityView = v.object({
  activityId: ActivityFields.activityId,
  app: ActivityFields.app,
  about: ActivityFields.about,
  polisId: ActivityFields.polisId,
  kind: ActivityFields.kind,
  title: ActivityFields.title,
  text: ActivityFields.text,
  link: ActivityFields.link,
  dueAt: ActivityFields.dueAt,
  refs: ActivityFields.refs,
  openedAt: ActivityFields.openedAt,
  openedBy: ActivityFields.openedBy,
  people: v.pipe(
    F.sensitive(v.array(PersonView)),
    v.description('Кого звали и кто пришёл сам, по порядку появления'),
  ),
  previous: ActivityFields.previous,
  closed: ActivityFields.closed,
});

const PersonVo = v.strictObject({
  personId,
  as: ActivityFields.role,
  invited: v.pipe(
    v.optional(
      v.strictObject({
        at: ActivityFields.invitedAt,
        by: ActivityFields.invitedBy,
      }),
    ),
    v.description('Когда и кто позвал; нет — пришёл сам'),
  ),
  marks: ActivityFields.marks,
});

/** Схема строгая: незнакомое поле останавливает чтение, а не стирается. */
export const ActivityState = v.strictObject({
  ...BaseEntityFields,
  app: ActivityFields.app,
  about: ActivityFields.about,
  polisId: ActivityFields.polisId,
  kind: ActivityFields.kind,
  title: ActivityFields.title,
  text: ActivityFields.text,
  link: ActivityFields.link,
  dueAt: ActivityFields.dueAt,
  refs: ActivityFields.refs,
  openedAt: ActivityFields.openedAt,
  openedBy: ActivityFields.openedBy,
  people: v.pipe(
    F.sensitive(v.array(PersonVo)),
    v.description('Кого звали и кто пришёл сам, по порядку появления'),
  ),
  previous: ActivityFields.previous,
  closed: ActivityFields.closed,
});

export type ActivityState = v.InferOutput<typeof ActivityState>;
export type Person = ActivityState['people'][number];
export type PersonView = v.InferOutput<typeof PersonView>;
export type Closed = v.InferOutput<typeof ClosedVo>;

/** Кого зовут: до ста за раз, каждый — один раз. */
export const PeopleInput = v.pipe(
  F.sensitive(v.array(v.strictObject({ personId, as: roleOf(line) }))),
  v.description('Кого зовут и в какой роли, до 100; человек — один раз'),
  v.maxLength(PEOPLE_AT_ONCE, 'За один вызов — до 100 человек'),
  v.check(
    (people) =>
      new Set(people.map((each) => each.personId)).size === people.length,
    'Человек в списке — один раз',
  ),
);

export const OpenActivityInput = actionInput({
  activityId: v.pipe(
    ActivityFields.activityId,
    v.description(
      'Id мероприятия от приложения; выводи его из повода: по нему узнаётся повтор',
    ),
  ),
  about: AboutVo,
  kind: line('Вид; какие бывают, решает приложение'),
  title: line('Название: его видят люди'),
  text: textOf(block),
  link: linkOf(line),
  dueAt: ActivityFields.dueAt,
  refs: ActivityFields.refs,
  people: v.pipe(
    v.optional(PeopleInput),
    v.description('Кого зовут сразу; нет — никого, позовёшь потом'),
  ),
});

/** Название не снимают: без него мероприятия нет. */
export const EditActivityInput = actionInput({
  activityId: ActivityFields.activityId,
  title: v.pipe(
    v.optional(line('Название: его видят люди')),
    v.description('Новое название; нет — прежнее'),
  ),
  text: v.pipe(
    v.optional(v.nullable(F.sensitive(block('Описание')))),
    v.description('Новое описание; null — снять; нет — прежнее'),
  ),
  dueAt: v.pipe(
    v.optional(v.nullable(F.timestamp('дня, до которого ждут'))),
    v.description('Новый день; null — снять; нет — прежний'),
  ),
});

export const MarkActivityInput = v.pipe(
  actionInput({
    activityId: ActivityFields.activityId,
    personId,
    state: F.picklist(
      ['taken', 'done', 'again', 'declined'],
      'Взял, сделал, просят снова, отказался',
    ),
    answer: v.pipe(
      v.optional(answerOf(line)),
      v.description('С каким ответом сделал; только с done; нет — не назван'),
    ),
    as: v.pipe(
      v.optional(roleOf(line)),
      v.description('Роль; читается, только если человека в списке нет'),
    ),
    at: v.pipe(
      v.optional(F.timestamp('события')),
      v.description('Когда это случилось; нет или позже нынешнего — сейчас'),
    ),
  }),
  v.check(
    ({ state, answer }) => state === 'done' || answer === undefined,
    'Ответ называют только с done',
  ),
);

export const CloseActivityInput = actionInput({
  activityId: ActivityFields.activityId,
  outcome: OutcomeVo,
  reason: reasonOf(block),
});

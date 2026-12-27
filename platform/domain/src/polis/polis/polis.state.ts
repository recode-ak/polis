import { AppName, HappenedVo, TextFields, TextLimits } from '@polis/kernel';
import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';

/** Кто полис; подразделение делят по функции, проект собирает разные (214). */
export const PolisKind = F.picklist(
  ['project', 'department', 'company'],
  'Вид полиса: проект-полис, подразделение, компания',
);

export type PolisKind = v.InferOutput<typeof PolisKind>;

/** Кем полис становится потом: проектом — никогда. */
export const NewPolisKind = F.picklist(
  ['department', 'company'],
  'Новый вид: подразделение или компания',
);

/** Кто внутри кого стоит: и место нового полиса, и списки в ответе — отсюда. */
export const KINDS_INSIDE: Record<PolisKind, readonly PolisKind[]> = {
  company: ['project', 'department', 'company'],
  department: ['project', 'department'],
  project: ['project'],
};

/**
 * Вид в событиях и ответах — текст: приложение на прежнем теге прочтёт и вид,
 * которого ещё не знает.
 */
export const PolisKindText = v.pipe(
  v.string(),
  v.description(
    'Вид полиса: company — компания, project — проект-полис, department — подразделение; могут появиться новые',
  ),
);

/** Поля, которые человек вводит и читает, — для событий и операций. */
export const PolisFields = {
  name: TextFields.line('Имя компании'),
  description: TextFields.block('Описание компании'),
  voicePath: TextFields.block('Как в компании получают голос'),
  personId: F.uuid('человека, о котором запись'),
  voice: F.boolean('Принят сразу с голосом'),
  recordNo: F.int('Номер записи в истории компании'),
  periodId: F.uuid('периода участника'),
  /** Слова приложения: своих итогов у polis нет. */
  outcome: TextFields.line('Итог участника'),
  basis: TextFields.line('Основание'),
  /** Пояснение в несколько строк, документы — ссылками в нём. */
  leaderBasis: TextFields.block('Причина смены руководителя'),
  /** Текст, а не перечень: убранное из списка имя читается, новое — тоже. */
  ownerApp: F.string('Имя приложения-хозяина'),
};

/** Хозяин в состоянии, записях и ответах: его может не быть. */
export const OwnerAppText = v.pipe(
  v.optional(PolisFields.ownerApp),
  v.description(
    'Приложение, которое ведёт полис, — имя из listApps: меняют полис и его дела только из него. Нет — не назван, меняют из любого: от родителя хозяин не переходит',
  ),
);

/** Набор в состоянии и ответах. */
export const EnrollmentOpen = v.pipe(
  v.optional(F.boolean('Набор открыт')),
  v.description(
    'Набор открыт: в участники вступают сами; нет — закрыт, добавляет организатор или приложение-хозяин',
  ),
);

/** День и основание закрытия; состояние хранит ещё номер записи. */
const CLOSED_FIELDS = {
  at: F.timestamp('закрытия'),
  basis: v.pipe(
    PolisFields.basis,
    v.description('Каким проектом закрыт и чем тот кончился'),
  ),
  happened: v.optional(HappenedVo),
};

/** Закрытие в ответах. */
export const PolisClosed = v.pipe(
  v.optional(v.object(CLOSED_FIELDS)),
  v.description(
    'Полис закрыт вместе со своим проектом: когда и почему; нет — открыт',
  ),
);

/** Действующий текст компании и с какого дня он действует. */
const edition = <S extends v.GenericSchema<string>>(text: S) =>
  v.strictObject({ text, since: F.timestamp('начала действия') });

/** Член компании: день последнего вступления, голос и место в группе. */
const PolisMemberVo = v.strictObject({
  personId: F.uuid('члена компании'),
  since: F.timestamp('вступления'),
  voiceSince: v.pipe(
    v.optional(F.timestamp('получения голоса')),
    v.description('С какого дня голос; нет — голоса нет'),
  ),
  organizerSince: v.pipe(
    v.optional(F.timestamp('вступления в организаторы')),
    v.description('С какого дня организатор; нет — не организатор'),
  ),
});

/** Начало или конец периода: когда, как и почему; `record` — номер записи. */
const step = <S extends v.GenericSchema<string>>(how: S) =>
  v.strictObject({
    at: F.timestamp('перемены'),
    how,
    basis: v.pipe(
      v.optional(PolisFields.basis),
      v.description('Причина; нет — не названа'),
    ),
    happened: v.optional(HappenedVo),
    record: PolisFields.recordNo,
  });

/** Период участника; открыт у человека один — последний. */
const PeriodVo = v.strictObject({
  periodId: PolisFields.periodId,
  came: v.pipe(
    step(F.picklist(['joined', 'added'], 'Как пришёл')),
    v.description('Начало периода'),
  ),
  gone: v.pipe(
    v.optional(step(F.picklist(['left', 'ended', 'accepted'], 'Как закончил'))),
    v.description('Конец периода; нет — участник сейчас'),
  ),
});

/** Человек за полисом: все его периоды и один итог. */
const ParticipantVo = v.strictObject({
  personId: F.uuid('участника'),
  periods: v.pipe(v.array(PeriodVo), v.description('От старого к новому')),
  outcome: v.pipe(
    v.optional(
      v.strictObject({
        text: PolisFields.outcome,
        at: F.timestamp('итога'),
        by: v.pipe(
          v.optional(F.uuid('назвавшего итог')),
          v.description('Нет — итог назвало приложение'),
        ),
        app: v.pipe(
          v.optional(F.string('Приложение, назвавшее итог')),
          v.description('Нет — итог назвал человек'),
        ),
        happened: v.optional(HappenedVo),
      }),
    ),
    v.description('Итог сейчас, автор — `by` или `app`; нет — не назван'),
  ),
});

/**
 * Entity компании — единственное место структуры состояния. Здесь — только
 * «как сейчас»: что было, хранят события. День регистрации — `createdAt`.
 * Схема строгая: поле другой версии — отказ, а не тихое стирание.
 */
export const PolisState = v.strictObject({
  ...BaseEntityFields,
  kind: v.pipe(
    v.optional(PolisKind),
    v.description('Вид полиса; нет — компания, что стоит сама'),
  ),
  parentId: v.pipe(
    v.optional(F.uuid('полиса, внутри которого стоит')),
    v.description('Внутри кого стоит; нет — стоит сам'),
  ),
  name: PolisFields.name,
  formerNames: v.pipe(
    v.array(PolisFields.name),
    v.description(
      'Прежние имена, от старого к новому: сосед у того же родителя их не возьмёт',
    ),
  ),
  description: v.pipe(
    v.optional(edition(PolisFields.description)),
    v.description('Описание компании; нет — не записано'),
  ),
  voicePath: v.pipe(
    v.optional(edition(PolisFields.voicePath)),
    v.description('Как здесь получают голос; нет — не записано'),
  ),
  /** Когда заведён, если прошлое перенесли; день записи — `createdAt`. */
  happened: v.optional(HappenedVo),
  ownerApp: OwnerAppText,
  leaderId: F.uuid('руководителя'),
  members: v.pipe(
    v.array(PolisMemberVo),
    v.description('Члены в порядке вступления, руководитель среди них'),
  ),
  participants: v.pipe(
    v.optional(v.array(ParticipantVo)),
    v.description(
      'Участники, и ушедшие, в порядке первого прихода; нет — никого не было',
    ),
  ),
  enrollmentOpen: EnrollmentOpen,
  closed: v.pipe(
    v.optional(
      v.strictObject({ ...CLOSED_FIELDS, record: PolisFields.recordNo }),
    ),
    v.description('Закрыт вместе со своим проектом; нет — открыт'),
  ),
  lastRecord: F.int('Номер последней записи в истории'),
});

export type PolisState = v.InferOutput<typeof PolisState>;

/**
 * Тексты, какими их принимают действия, — с пределом длины. В хранении и
 * ответах предела нет.
 */
export const PolisInputFields = {
  name: TextLimits.line(PolisFields.name),
  description: TextLimits.block(PolisFields.description),
  voicePath: TextLimits.block(PolisFields.voicePath),
  basis: TextLimits.line(PolisFields.basis),
  leaderBasis: TextLimits.block(PolisFields.leaderBasis),
  ownerApp: AppName,
  outcome: TextLimits.line(PolisFields.outcome),
};

/** Зачем заводят полис, кто его ведёт и в каком приложении — во входе обеих операций. */
export const FoundingFields = {
  basis: PolisInputFields.basis,
  leaderId: F.uuid('руководителя'),
  organizerIds: v.pipe(
    v.optional(v.array(F.uuid('организатора'))),
    v.description(
      'Другие организаторы, сразу с голосом; повтор и сам руководитель — не в счёт',
    ),
  ),
  ownerApp: v.pipe(
    v.optional(PolisInputFields.ownerApp),
    v.description('Приложение, которое ведёт полис; нет — не назван'),
  ),
};

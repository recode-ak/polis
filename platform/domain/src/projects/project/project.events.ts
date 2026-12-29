import { HappenedField, RecordFields, TextFields } from '@polis/kernel';
import { EventDef, F } from 'dmg-core';
import * as v from 'valibot';
import {
  ClosingFields,
  DecisionFields,
  GoalAcceptanceVo,
  ProjectFields,
  StageFields,
  WordsFields,
} from './project.state';

/** Что было до перемены. */
const was = <E extends v.ObjectEntries>(entries: E) =>
  v.pipe(v.object(entries), v.description('Что было до этой записи'));

/** Полис проекта, каким его звали в день передачи. */
const polis = (label: string) =>
  v.pipe(
    v.optional(
      v.object({
        polisId: F.uuid('полиса'),
        name: TextFields.line('Имя полиса на тот день'),
      }),
    ),
    v.description(label),
  );

/** Другая цель, какой её звали в день записи. */
const goal = (label: string) =>
  v.pipe(
    v.optional(
      v.object({ projectId: F.uuid('цели'), name: ProjectFields.name }),
    ),
    v.description(label),
  );

/** «Как проверить» у вложенной цели бывает и не сказано. */
const newCheck = (label: string) =>
  v.pipe(v.optional(v.nullable(StageFields.check)), v.description(label));

/** Запись о стадии: о какой. */
const AboutStageFields = { ...RecordFields, stage: StageFields.stage };

/**
 * Каждая запись истории — событие с её содержанием; имя — вид записи. Слова в
 * нём первые: их исправление — своё событие.
 */
export const ProjectEvents = EventDef.define('projects.project', {
  created: {
    label: 'Проект заведён',
    description:
      'Организатор полиса завёл в нём проект и назвал, кто его ведёт; у проекта со своим полисом это руководитель полиса в день заведения. Стадий в нём ещё нет.',
    payload: v.object({
      ...RecordFields,
      name: ProjectFields.name,
      result: ProjectFields.result,
      managerId: ProjectFields.managerId,
      customer: ProjectFields.customer,
      due: ProjectFields.due,
      current: v.pipe(
        ProjectFields.current,
        v.description('Да — цель завели сразу в «Текущие»; нет — в «Дела»'),
      ),
      fromTask: v.pipe(
        v.optional(
          v.object({
            taskId: F.uuid('задачи'),
            text: TextFields.line('Что было сделать'),
          }),
        ),
        v.description('Задача, которая стала этой целью; нет — завели сразу'),
      ),
      goal: goal('Цель, внутри которой завели эту; нет — верхняя'),
      check: v.pipe(
        v.optional(StageFields.check),
        v.description(
          'Как проверить, что готово, — у вложенной; нет — не сказано',
        ),
      ),
      before: goal(
        'Перед какой соседней поставили вложенную; нет — в конец или это верхняя',
      ),
      happened: HappenedField,
    }),
  },
  changed: {
    label: 'Проект изменён',
    description:
      'У проекта новое имя, результат, заказчик или срок, его передали другому полису либо цель переместили — в «Текущие» или в «Дела»; названо только то, что изменилось.',
    payload: v.object({
      ...RecordFields,
      name: ProjectFields.newName,
      result: ProjectFields.newResult,
      customer: ProjectFields.newCustomer,
      due: ProjectFields.newDue,
      check: newCheck(
        'Как теперь проверить вложенную; null — больше не сказано; нет — по-прежнему',
      ),
      current: ProjectFields.newCurrent,
      polis: polis('Какому полису передан; нет — не передавали'),
      acceptorId: v.pipe(
        v.optional(v.null()),
        v.description(
          'null — передача сняла принимающего: в новом полисе его нет; нет поля — о нём запись не говорит',
        ),
      ),
      reason: ProjectFields.changeReason,
      was: was({
        name: v.pipe(
          ProjectFields.newName,
          v.description('Прежнее имя; нет — имя не меняли'),
        ),
        result: v.pipe(
          ProjectFields.newResult,
          v.description('Прежний результат; нет — не меняли'),
        ),
        customer: v.pipe(
          ProjectFields.newCustomer,
          v.description(
            'Прежний заказчик; null — проект был для себя; нет — не меняли',
          ),
        ),
        due: v.pipe(
          ProjectFields.newDue,
          v.description('Прежний срок; null — не был назван; нет — не меняли'),
        ),
        check: newCheck(
          'Как хотели проверить раньше; null — не было сказано; нет — не меняли',
        ),
        current: v.pipe(
          ProjectFields.newCurrent,
          v.description(
            'Где цель была: да — в «Текущих», нет — в «Делах»; нет поля — не перемещали',
          ),
        ),
        polis: polis('Из какого полиса передан; нет — не передавали'),
        acceptorId: v.pipe(
          v.optional(ProjectFields.acceptorId),
          v.description(
            'Кто принимал до передачи и не остался; нет — принимающего она не сняла',
          ),
        ),
      }),
    }),
  },
  managerAssigned: {
    label: 'Сменён руководитель проекта',
    description: 'Проект ведёт другой член компании.',
    payload: v.object({
      ...RecordFields,
      managerId: ProjectFields.managerId,
      reason: ProjectFields.reason,
      was: was({ managerId: F.uuid('прежнего руководителя проекта') }),
    }),
  },
  ownPolisGiven: {
    label: 'Цель стала проектом',
    description:
      'У дела появился свой полис: дальше управляют им организаторы этого полиса, а ведёт его руководитель. Стадии, приёмки, сроки и история — те же. Свой полис у дела насовсем, второй такой записи не будет.',
    payload: v.object({
      ...RecordFields,
      ownPolis: v.pipe(
        v.object({
          polisId: F.uuid('своего полиса проекта'),
          name: TextFields.line('Имя полиса на тот день'),
        }),
        v.description('Какой полис дали'),
      ),
      managerId: F.uuid('руководителя полиса на тот день: он ведёт проект'),
      acceptorId: v.pipe(
        v.optional(v.null()),
        v.description(
          'null — принимающий снят: в своём полисе его нет; нет поля — о нём запись не говорит',
        ),
      ),
      current: v.pipe(
        v.optional(v.literal(false)),
        v.description(
          'false — цель ушла из «Текущих»: проект там не стоит; нет поля — она в них не стояла',
        ),
      ),
      reason: ProjectFields.reason,
      was: was({
        managerId: F.uuid('того, кто вёл цель'),
        current: v.pipe(
          v.optional(v.literal(true)),
          v.description('Да — цель стояла в «Текущих»; нет — в «Делах»'),
        ),
        acceptorId: v.pipe(
          v.optional(ProjectFields.acceptorId),
          v.description(
            'Кто принимал и не остался; нет — принимающего не сняли',
          ),
        ),
      }),
    }),
  },
  acceptorAssigned: {
    label: 'Назван, сменён или снят принимающий',
    description:
      'Принимать, возвращать и закрывать выполненным теперь будет названный; сняли — снова любой организатор управляющего полиса.',
    payload: v.object({
      ...RecordFields,
      acceptorId: v.pipe(
        v.nullable(ProjectFields.acceptorId),
        v.description('Кто теперь принимает; null — сняли'),
      ),
      reason: ProjectFields.reason,
      was: was({
        acceptorId: v.pipe(
          v.nullable(ProjectFields.acceptorId),
          v.description('Кто принимал раньше; null — не был назван'),
        ),
      }),
    }),
  },
  stageAdded: {
    label: 'Стадия добавлена',
    description:
      'В плане новая стадия. Часть разделённой называет, из какой она выделена.',
    payload: v.object({
      ...AboutStageFields,
      name: StageFields.name,
      result: StageFields.result,
      check: StageFields.check,
      due: StageFields.due,
      before: StageFields.before,
      splitFrom: StageFields.splitFrom,
    }),
  },
  stageChanged: {
    label: 'Стадия изменена',
    description:
      'У стадии новое имя, обещанное или способ проверки; названо только то, что изменилось.',
    payload: v.object({
      ...AboutStageFields,
      name: StageFields.newName,
      result: StageFields.newResult,
      check: StageFields.newCheck,
      reason: StageFields.changeReason,
      was: was({
        name: v.pipe(
          StageFields.newName,
          v.description('Прежнее имя; нет — имя не меняли'),
        ),
        result: v.pipe(
          StageFields.newResult,
          v.description('Что обещали раньше; нет — не меняли'),
        ),
        check: v.pipe(
          StageFields.newCheck,
          v.description('Как хотели проверить раньше; нет — не меняли'),
        ),
      }),
    }),
  },
  stageDueMoved: {
    label: 'Срок стадии изменён',
    description: 'Срок стадии назвали, перенесли или сняли.',
    payload: v.object({
      ...AboutStageFields,
      due: StageFields.newDue,
      reason: StageFields.dueReason,
      was: was({
        due: v.pipe(
          StageFields.newDue,
          v.description('Прежний срок; null — не был назван'),
        ),
      }),
    }),
  },
  stageSplit: {
    label: 'Стадия разделена',
    description:
      'Стадия ушла из плана; её части — следом, событиями о новых стадиях.',
    payload: v.object({ ...AboutStageFields, reason: StageFields.reason }),
  },
  stageRemoved: {
    label: 'Стадия убрана',
    description: 'Стадия ушла из плана; номер её другой не достаётся.',
    payload: v.object({ ...AboutStageFields, reason: StageFields.reason }),
  },
  stageStarted: {
    label: 'Стадия начата',
    description: 'Стадию взяли в работу; идти могут несколько сразу.',
    payload: v.object(AboutStageFields),
  },
  stageSubmitted: {
    label: 'Стадия сдана',
    description: 'Стадия готова, по мнению сдавшего, и ждёт приёмки.',
    payload: v.object({
      ...AboutStageFields,
      ready: StageFields.ready,
      where: StageFields.where,
    }),
  },
  stageAccepted: {
    label: 'Стадия принята',
    description:
      'Сданную стадию принял названный принимающий, а не назван — организатор управляющего полиса. Приёмка не откатывается: второй раз о той же стадии события не будет.',
    payload: v.object({
      ...AboutStageFields,
      words: StageFields.words,
      ...DecisionFields,
    }),
  },
  stageReturned: {
    label: 'Стадия возвращена',
    description: 'Сдача не годится: стадия снова идёт.',
    payload: v.object({
      ...AboutStageFields,
      words: StageFields.remark,
      ...DecisionFields,
    }),
  },
  goalStarted: {
    label: 'Вложенная цель начата',
    description: 'Цель внутри другой взяли в работу.',
    payload: v.object({ ...RecordFields, happened: HappenedField }),
  },
  goalSubmitted: {
    label: 'Вложенная цель сдана',
    description: 'Цель готова, по мнению сдавшего, и ждёт приёмки.',
    payload: v.object({
      ...RecordFields,
      ready: StageFields.ready,
      where: StageFields.where,
    }),
  },
  goalReturned: {
    label: 'Вложенная цель возвращена',
    description: 'Сдача не годится: цель снова в работе.',
    payload: v.object({
      ...RecordFields,
      words: StageFields.remark,
      ...DecisionFields,
    }),
  },
  completed: {
    label: 'Проект выполнен',
    description:
      'Проект закрыл названный принимающий, а не назван — организатор управляющего полиса: приняты все стадии плана, а если их нет — названо, что приняли. Закрытый не открывается.',
    payload: v.object({
      ...RecordFields,
      words: v.pipe(
        v.optional(ClosingFields.words),
        v.description('Что приняли; нет — не назвали, позже не добавить'),
      ),
      // Не полем `basis`: так «История» зовёт слова с редакциями.
      acceptance: v.pipe(
        v.optional(v.object(GoalAcceptanceVo.entries)),
        v.description(
          'Как приняли вложенную цель; нет — верхняя или закрыло приложение, без приёмки',
        ),
      ),
      happened: HappenedField,
    }),
  },
  stopped: {
    label: 'Проект остановлен или отменён',
    description:
      'Организатор управляющего полиса остановил или отменил проект и сказал почему; отменённый — с признаком cancelled. С became — не остановили, а полис проекта стал другого вида и работает дальше. Закрытый не открывается.',
    payload: v.object({
      ...RecordFields,
      reason: ProjectFields.reason,
      cancelled: ClosingFields.cancelled,
      became: ClosingFields.became,
      stoppedWith: v.pipe(
        v.optional(F.uuid('внешней цели')),
        v.description(
          'Внешняя цель, вместе с которой остановлена эта; нет — остановили её саму',
        ),
      ),
      happened: HappenedField,
    }),
  },
  wordsCorrected: {
    label: 'Слова исправлены',
    description:
      'Автор записи исправил свои слова; сама запись не меняется. Бывает и у закрытого проекта.',
    payload: v.object({
      ...RecordFields,
      ...WordsFields,
      was: was({
        text: v.pipe(
          WordsFields.text,
          v.description('Слова до этого исправления'),
        ),
      }),
    }),
  },
});

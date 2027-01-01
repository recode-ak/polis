import { F } from 'dmg-core';
import * as v from 'valibot';

// Структура дел, какой её хранит итог дня и недели. Люди, полисы и цели — id,
// имена подставит чтение; состояние, счёт и тексты — на миг сборки. Списки и
// тексты — целиком: пределы показа держит чтение.

const StepVo = v.picklist([
  'next',
  'started',
  'submitted',
  'accepted',
  'done',
  'stopped',
]);

const StateVo = v.strictObject({
  step: v.pipe(StepVo, v.description('На чём стояло дело в конце промежутка')),
  at: v.pipe(F.timestamp('состояния'), v.description('С какого мига так')),
  earlier: v.pipe(
    v.optional(v.literal(true)),
    v.description(
      'Закрыто до начала промежутка, в steps его нет; нет — открыто или закрыто за промежуток',
    ),
  ),
  people: v.pipe(
    v.optional(v.array(F.uuid('человека'))),
    v.description(
      'У сданного — кто вправе принять, у идущего — кто ведёт, у принятого — кто принял; в строках проектов нет',
    ),
  ),
});

const TaskVo = v.strictObject({
  taskId: F.uuid('задачи'),
  text: F.string('Что нужно сделать'),
  state: v.pipe(
    v.picklist(['waiting', 'active', 'open', 'done']),
    v.description('Состояние на конец промежутка'),
  ),
  agent: v.pipe(
    v.optional(v.literal(true)),
    v.description('Ведёт агент; нет — не агент'),
  ),
  personId: v.pipe(
    v.optional(F.uuid('человека')),
    v.description(
      'Исполнитель, у сделанной — кто закрыл; нет — назвать некого',
    ),
  ),
  at: v.pipe(
    v.optional(F.timestamp('закрытия')),
    v.description('Когда сделана; нет — открыта'),
  ),
});

const TOTALS = {
  doneTotal: F.int('Сколько сделано за всё время'),
  total: F.int('Сколько всего за всё время: сделанные и открытые'),
};

const TopicVo = v.strictObject({
  topic: v.pipe(
    v.optional(F.string('Тема, а у рассказа об ушедшей цели — её имя')),
    v.description('Нет — записи без темы'),
  ),
  text: F.string('Последняя запись темы'),
  at: F.timestamp('последней записи'),
  count: F.int('Сколько записей за промежуток'),
  people: v.pipe(
    v.optional(v.array(F.uuid('человека'))),
    v.description('Чьи записи; нет — человек не назван'),
  ),
});

const BlockerVo = v.strictObject({
  polisId: F.uuid('полиса, где стояло дело'),
  goalId: v.pipe(
    v.optional(F.uuid('цели')),
    v.description(
      'Чья помеха: сама цель, а у помехи глубже — прямо внутренняя, где она лежит; нет — самого полиса',
    ),
  ),
  topic: v.optional(F.string('Тема работы')),
  text: F.string('Что мешает, как записано'),
  day: F.day('Когда о ней сказали в последний раз, ГГГГ-ММ-ДД'),
});

const count = (label: string) => v.optional(F.int(label));
const StepsField = v.pipe(
  v.optional(
    v.strictObject({
      submitted: count('Сколько ждёт приёмки'),
      started: count('Сколько в работе'),
      next: count('Сколько впереди'),
      accepted: count('Сколько принято'),
      done: count('Сколько закрыло приложение'),
      stopped: count('Сколько остановлено'),
    }),
  ),
  v.description(
    'Счёт показанных целей по состояниям, кроме закрытых раньше; нуля нет',
  ),
);

const OutsideField = v.pipe(
  v.optional(
    v.strictObject({
      count: F.int('Сколько записей на него самого, и закрытые задачи'),
      tasks: v.pipe(
        v.optional(
          v.strictObject({
            done: F.int('Сколько сделано за промежуток'),
            open: F.int('Сколько открыто на конец промежутка'),
          }),
        ),
        v.description('Задачи «Текущих»; нет — их нет или это цель'),
      ),
    }),
  ),
  v.description(
    'Записанное на само место, а у компании и подразделения — и на подразделения внутри, но не на цели; нет — нечего или это цель без вложенных',
  ),
);

/** Общее у строк цели и проекта. */
const ROW = {
  current: v.pipe(
    v.optional(v.literal(true)),
    v.description('Цель стоит в «Текущих»'),
  ),
  due: v.optional(F.day('Срок, ГГГГ-ММ-ДД')),
  tasks: v.pipe(
    v.optional(
      v.strictObject({
        ...TOTALS,
        done: F.int('Сколько сделано за промежуток'),
      }),
    ),
    v.description('Счёт задач цели; нет — их не было или это полис'),
  ),
  brief: v.pipe(
    v.optional(F.string('Начало рассказа приложения')),
    v.description('Есть — рассказало приложение, и дел в строке нет'),
  ),
};

const GoalRowVo = v.strictObject({
  goalId: F.uuid('цели'),
  state: v.pipe(
    StateVo,
    v.description('На чём стояла цель в конце промежутка'),
  ),
  count: F.int('Сколько записей в ней и вложенных, и закрытые задачи'),
  ...ROW,
});
const GoalsField = v.pipe(
  v.optional(v.array(GoalRowVo)),
  v.description('Цели прямо внутри, по порядку показа; нет — показать нечего'),
);

const ProjectRowVo = v.strictObject({
  polisId: F.uuid('полиса'),
  goalId: v.pipe(
    v.optional(F.uuid('цели')),
    v.description('О какой цели строка; нет — о самом полисе'),
  ),
  state: v.pipe(
    v.optional(StateVo),
    v.description('Состояние цели, есть и рядом с brief; нет — это полис'),
  ),
  ...ROW,
  count: v.pipe(
    v.optional(F.int('Сколько записей у цели и вложенных')),
    v.description('Нет — строка о полисе или без дел'),
  ),
  steps: StepsField,
  goals: GoalsField,
  goalsTotal: v.pipe(
    v.optional(F.int('Сколько целей заведено прямо внутри')),
    v.description('Нет — строка без дел: brief или «Данных нет»'),
  ),
  outside: OutsideField,
  blockersTotal: v.pipe(
    v.optional(F.int('Сколько живых помех')),
    v.description('Сколько их в итоге самого места; нет — ни одной'),
  ),
});

const DeedsVo = v.strictObject({
  state: v.pipe(
    v.optional(StateVo),
    v.description('Состояние цели; нет — итог не о цели'),
  ),
  current: ROW.current,
  count: v.pipe(
    v.optional(F.int('Сколько записей у цели и вложенных, и закрытые задачи')),
    v.description('Для строки; нет — итог не о цели'),
  ),
  goalsTotal: v.pipe(
    v.optional(F.int('Сколько целей заведено прямо внутри')),
    v.description('Для строки; нет — итог компании, подразделения'),
  ),
  tasks: v.pipe(
    v.optional(
      v.strictObject({
        done: v.pipe(
          v.array(TaskVo),
          v.description('Сделанные за промежуток, по порядку закрытия'),
        ),
        open: v.pipe(
          v.array(TaskVo),
          v.description('Открытые, по порядку заведения'),
        ),
        ...TOTALS,
      }),
    ),
    v.description('Задачи цели; нет — их не было или это не цель'),
  ),
  topics: v.pipe(
    v.optional(v.array(TopicVo)),
    v.description(
      'Темы записанного на саму цель или проект, поздние раньше; нет — не записано',
    ),
  ),
  goals: GoalsField,
  projects: v.pipe(
    v.optional(v.array(ProjectRowVo)),
    v.description(
      'Строки проектов внутри по порядку показа, у компании и подразделения — и целей прямо в них; нет — ни одной',
    ),
  ),
  outside: OutsideField,
  steps: StepsField,
  blockers: v.pipe(
    v.optional(v.array(BlockerVo)),
    v.description(
      'Живые помехи открытой цели или проекта, все, по порядку показа; нет — ни одной',
    ),
  ),
});

/**
 * Схема строгая: незнакомое поле останавливает чтение, а не стирается. Слова
 * людей — задачи, темы, помехи — в журнал операций не идут: скрыто всё.
 */
export const DeedsField = v.pipe(
  v.optional(F.sensitive(DeedsVo)),
  v.description('Итог структурой дел; нет — итог словами'),
);

export type PlaceDeeds = v.InferOutput<typeof DeedsVo>;
export type DealState = v.InferOutput<typeof StateVo>;
export type DealStep = DealState['step'];
export type DeedTask = v.InferOutput<typeof TaskVo>;
export type DeedTopic = v.InferOutput<typeof TopicVo>;
export type DeedBlocker = v.InferOutput<typeof BlockerVo>;
export type GoalRow = v.InferOutput<typeof GoalRowVo>;
export type ProjectRow = v.InferOutput<typeof ProjectRowVo>;

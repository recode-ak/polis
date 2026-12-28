import { EventDef, F } from 'dmg-core';
import * as v from 'valibot';
import { StageFields } from './project.state';

const about = {
  app: F.string('Приложение, которому весть'),
  projectId: F.uuid('проекта'),
  polisId: F.uuid('полиса, который управляет проектом'),
};
const aboutNested = {
  ...about,
  goalId: F.uuid('внешней цели, внутри которой стоит эта'),
};
const outcome = v.pipe(
  v.string(),
  v.description(
    'Чем кончился: completed — выполнен, stopped — остановлен, cancelled — отменён, became — его полис сменил вид и работает дальше; могут появиться новые',
  ),
);
const aboutStage = v.object({ ...about, stage: StageFields.stage });

/** Кому весть и о чём её переспросить: одно у всех вестей о проекте. */
const HOME =
  'Слышит приложение-хозяин управляющего полиса: своего у проекта, у цели — того, где она стоит; хозяина нет — нет и вести. Что стало сейчас — в getProject.';

/**
 * Вести о проекте другим приложениям: только id, слова читатель берёт сам. В
 * «Историю» они не идут: каждая — вслед за своей записью, `ProjectEvents`.
 */
export const ProjectNoticeEvents = EventDef.define('projects.project', {
  stageAwaits: {
    label: 'Стадия ждёт приёмки',
    description: `Стадию сдали. ${HOME}`,
    exposed: true,
    payload: aboutStage,
  },
  stageBack: {
    label: 'Стадию вернули',
    description: `Сдачу не приняли, стадия снова идёт. ${HOME}`,
    exposed: true,
    payload: aboutStage,
  },
  stagePassed: {
    label: 'Стадию приняли',
    description: `Стадия принята, кем бы и откуда бы ни приняли. ${HOME}`,
    exposed: true,
    payload: aboutStage,
  },
  closed: {
    label: 'Проект закрыт',
    description: `Проект или верхняя цель закрыты любым исходом; о вложенной — nestedClosed. Закрыли с днём, когда это случилось на деле, — вести нет: переносят прошлое. ${HOME}`,
    exposed: true,
    payload: v.object({ ...about, outcome }),
  },
  acceptorChanged: {
    label: 'Сменился принимающий',
    description: `Принимающего назвали, сменили или сняли, в том числе попутно: проект передали или цель получила свой полис, а в нём такого нет. О вложенной цели такой вести нет, а о верхней — повод перечитать, кто вправе принять внутри: acceptors в listNestedGoals. ${HOME}`,
    exposed: true,
    payload: v.object({
      ...about,
      acceptorId: v.pipe(
        v.optional(F.uuid('принимающего')),
        v.description('Кто принимает теперь; нет — любой организатор'),
      ),
    }),
  },
  nestedAwaits: {
    label: 'Вложенная цель ждёт приёмки',
    description: `Вложенную цель сдали. ${HOME}`,
    exposed: true,
    payload: v.object(aboutNested),
  },
  nestedBack: {
    label: 'Вложенную цель вернули',
    description: `Сдачу не приняли, вложенная снова в работе. ${HOME}`,
    exposed: true,
    payload: v.object(aboutNested),
  },
  nestedClosed: {
    label: 'Вложенная цель закрыта',
    description: `Вложенная закрыта любым исходом; приняли её люди или выполнило приложение, говорит step. Остановили вместе с внешней или закрыли с днём, когда это случилось на деле, — вести нет. ${HOME}`,
    exposed: true,
    payload: v.object({ ...aboutNested, outcome }),
  },
});

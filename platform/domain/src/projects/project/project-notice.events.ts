import { EventDef, F } from 'dmg-core';
import * as v from 'valibot';
import { StageFields } from './project.state';

const about = {
  app: F.string('Приложение, которому весть'),
  projectId: F.uuid('проекта'),
  polisId: F.uuid('полиса, который управляет проектом'),
};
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
    description: `Проект или цель закрыты любым исходом. Закрыли с днём, когда это случилось на деле, — вести нет: переносят прошлое. ${HOME}`,
    exposed: true,
    payload: v.object({
      ...about,
      outcome: v.pipe(
        v.string(),
        v.description(
          'Чем кончился: completed — выполнен, stopped — остановлен, cancelled — отменён, became — его полис сменил вид и работает дальше; могут появиться новые',
        ),
      ),
    }),
  },
  acceptorChanged: {
    label: 'Сменился принимающий',
    description: `Принимающего назвали, сменили или сняли, в том числе попутно: проект передали или цель получила свой полис, а в нём такого нет. ${HOME}`,
    exposed: true,
    payload: v.object({
      ...about,
      acceptorId: v.pipe(
        v.optional(F.uuid('принимающего')),
        v.description('Кто принимает теперь; нет — любой организатор'),
      ),
    }),
  },
});

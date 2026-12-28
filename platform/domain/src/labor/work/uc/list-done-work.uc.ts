import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { WorkArDef } from '../work.ar';
import { WorkState } from '../work.state';
import { WorkSummaryFields } from '../work-fields';

const { workId, endedAt, text, recordedAt, hiddenAt } = WorkSummaryFields;
const { projectId, personId, stage } = WorkState.entries;

/** Для «Отчётности»: имена людей, дел и стадий она ставит сама. */
export const ListDoneWorkUcDef = UseCaseDef.define({
  name: 'listDoneWork',
  label: 'Сделанная работа',
  description:
    'Записи работы по названным делам, которая кончилась в промежутке: чья, когда кончилась и записана, стадия номером и что сделано словами модели. Скрытая автором — без слов, с hiddenAt. Работы без слов, которую не скрывали, здесь нет: о сделанном она не говорит. Часов нет. Порядок не обещан.',
  type: 'query',
  aggregate: WorkArDef,
  callers: ['system'],
  policy: allowAll,
  input: actionInput({
    projectIds: v.pipe(
      v.array(projectId),
      v.description('По каким делам работа; незнакомое — просто без записей'),
    ),
    from: v.pipe(
      F.timestamp('начала промежутка'),
      v.description('С какого мига кончилась, включительно'),
    ),
    to: v.pipe(
      F.timestamp('конца промежутка'),
      v.description('До какого мига кончилась, не включая его'),
    ),
  }),
  output: v.array(
    v.object({
      ...{ workId, projectId, personId, stage, endedAt, recordedAt },
      text: F.sensitive(text),
      hiddenAt,
    }),
  ),
  errors: [],
});

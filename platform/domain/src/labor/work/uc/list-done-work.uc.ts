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
    'Записи работы, которая кончилась в промежутке, — по названным делам или одного человека, по всем делам, — или записи по id, тогда и без промежутка: чья, когда кончилась и записана, стадия номером и что сделано словами модели. Скрытая автором — без слов, с hiddenAt. Работы без слов, которую не скрывали, здесь нет: о сделанном она не говорит. Часов нет. Порядок не обещан.',
  type: 'query',
  aggregate: WorkArDef,
  callers: ['system'],
  policy: allowAll,
  input: v.pipe(
    actionInput({
      projectIds: v.pipe(
        v.optional(v.array(projectId)),
        v.description(
          'По каким делам работа; незнакомое — просто без записей; нет — названо другое',
        ),
      ),
      personId: v.pipe(
        v.optional(personId),
        v.description(
          'Чья работа; незнакомый — просто без записей; нет — названо другое',
        ),
      ),
      workIds: v.pipe(
        v.optional(v.array(workId)),
        v.description(
          'Эти записи; незнакомой в ответе просто нет; нет — названо другое',
        ),
      ),
      from: v.pipe(
        v.optional(F.timestamp('начала промежутка')),
        v.description(
          'С какого мига кончилась, включительно; нужно без workIds',
        ),
      ),
      to: v.pipe(
        v.optional(F.timestamp('конца промежутка')),
        v.description(
          'До какого мига кончилась, не включая его; нужно без workIds',
        ),
      ),
    }),
    v.check(
      ({ projectIds, personId, workIds }) =>
        [projectIds, personId, workIds].filter(Boolean).length === 1,
      'Нужно одно из трёх: projectIds, personId или workIds',
    ),
    v.check(
      ({ workIds, from, to }) =>
        workIds !== undefined || (from !== undefined && to !== undefined),
      'Нужны from и to: без них — только workIds',
    ),
  ),
  output: v.array(
    v.object({
      ...{ workId, projectId, personId, stage, endedAt, recordedAt },
      text: F.sensitive(text),
      hiddenAt,
    }),
  ),
  errors: [],
});

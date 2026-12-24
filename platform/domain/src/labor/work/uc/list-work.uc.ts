import { actionInput, PersonVo } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisErrors } from '../../../polis/contract';
import { GetProjectUcDef, ProjectErrors } from '../../../projects/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { WorkArDef } from '../work.ar';
import { WorkState } from '../work.state';

const { text, agent, cut } = WorkState.entries;
const { topic, phrase, blocker } = text.pipe[0].wrapped.entries;

/** Открыто всем, и гостю: ход проектов не скрывается. */
export const ListWorkUcDef = UseCaseDef.define({
  name: 'listWork',
  label: 'Что сделано по проекту',
  description:
    'Записи работы проекта, новые сверху: кто, когда, тема, что изменилось и что мешает. Их составила модель по сессиям агентов — это не приёмка: что принято, сказано в самом проекте. Запись появляется, когда сессия затихла, — до того работы здесь нет. Промежуток выбирает по концу работы: начатая раньше from и законченная после него — входит целиком. Пусто — за промежуток ничего не записано.',
  type: 'query',
  aggregate: WorkArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  calls: [GetProjectUcDef, GetUsersByIdsUcDef],
  input: actionInput({
    projectId: WorkState.entries.projectId,
    from: v.pipe(
      v.optional(F.timestamp('начала промежутка')),
      v.description('С какого момента, включительно; нет — с первой записи'),
    ),
    to: v.pipe(
      v.optional(F.timestamp('конца промежутка')),
      v.description('До какого момента, не включая его; нет — до последней'),
    ),
    topic: v.pipe(
      v.optional(v.string()),
      v.description(
        'Только эта тема; регистр и лишние пробелы не важны. Нет — все, и записи без темы',
      ),
    ),
  }),
  output: v.array(
    v.object({
      workId: F.uuid('записи'),
      person: v.pipe(PersonVo, v.description('Кто работал с агентом')),
      agent,
      startedAt: F.timestamp('начала первого хода'),
      endedAt: F.timestamp('конца последнего хода'),
      text: v.pipe(
        v.optional(v.object({ topic, phrase, blocker })),
        v.description(
          'Что сделано, словами модели. Нет — файлов проекта в этой работе не касались: известно только время',
        ),
      ),
      cut,
      recordedAt: F.timestamp('записи'),
    }),
  ),
  errors: [ProjectErrors.NOT_FOUND, PolisErrors.NOT_FOUND],
});

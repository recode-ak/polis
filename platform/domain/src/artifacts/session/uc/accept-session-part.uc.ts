import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { FindProjectsByReposUcDef } from '../../../projects/contract';
import { SessionArDef } from '../session.ar';
import { MarkFields, SessionErrors } from '../session.errors';
import { CutVo, PartFields, TurnVo } from '../session.state';

/** Свою сессию отдаёт любой человек: чья она, говорит вызов, а не вход. */
export const AcceptSessionPartUcDef = UseCaseDef.define({
  name: 'acceptSessionPart',
  label: 'Принять часть сессии',
  description:
    'Берёт следующую часть файла сессии и записывает законченные ходы — реплику и работу агента после неё — тем проектам, чьи репозитории они трогали. Слова очищены от ключей, токенов и паролей известного вида; вывод инструментов не хранится нигде. От работы вне проектов polis не остаётся ни слов, ни адреса — только отметка, докуда файл принят, и что человек в сессии говорил ещё: по этому видно, что реплика у проекта не единственная. Последний ход ждёт следующей реплики или 15 минут без прибавки: до тех пор next стоит на его начале, и следующую часть шлют оттуда — этот ход вместе с новыми строками. Новых строк нет — пришлите то же с next, но не раньше чем через 15 минут после прибавки: последний ход закроется. Часть с другого байта, в том числе уже принятая, — отказ SESSION_WRONG_FROM: в нём верный next, а записанное не меняется.',
  type: 'command',
  aggregate: SessionArDef,
  callers: ['user'],
  visible: true,
  policy: allowAll,
  calls: [FindProjectsByReposUcDef],
  input: actionInput(PartFields),
  output: v.object({
    ...MarkFields,
    turns: v.pipe(
      v.array(
        v.object({
          projectId: TurnVo.entries.projectId,
          count: F.int('Сколько ходов записано'),
        }),
      ),
      v.description(
        'Сколько ходов этой части записано каждому проекту; проекта нет — ему ничего',
      ),
    ),
    dropped: v.pipe(
      v.object({
        outside: F.int('Сколько ходов было вне проектов polis'),
        known: F.int(
          'Сколько ходов polis уже знал: они пришли в копии этой сессии',
        ),
        broken: F.int('Сколько строк не разобрать'),
      }),
      v.description('Что из этой части отброшено'),
    ),
    cut: v.pipe(
      v.array(CutVo),
      v.description(
        'Сколько и чего вырезано из записанных ходов; в отброшенных не считается. Пусто — ничего не нашлось',
      ),
    ),
  }),
  errors: [SessionErrors.WRONG_FROM],
  emits: [],
});

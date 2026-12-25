import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ListOpenProjectsUcDef } from '../../../projects/contract';
import { SessionArDef } from '../session.ar';
import { MarkFields, SessionErrors } from '../session.errors';
import { CutVo, PartFields, TurnVo } from '../session.state';

/** Свою сессию отдаёт любой человек: чья она, говорит вызов, а не вход. */
export const AcceptSessionPartUcDef = UseCaseDef.define({
  name: 'acceptSessionPart',
  label: 'Принять часть сессии',
  description:
    'Берёт следующую часть файла сессии и записывает законченные ходы — реплику и работу агента после неё — проектам, чьи файлы они трогали; каталоги проектов называет клиент. Запись агента о сделанном — строка polis-work в выводе инструмента — кончает ход и важнее каталога: она забирает работу сессии от прошлой записи до себя. Слова очищены от ключей, токенов и паролей известного вида; остальной вывод инструментов не хранится нигде. От работы вне проектов polis не остаётся ни слов, ни адреса — только отметка, докуда файл принят, и что человек в сессии говорил ещё: по этому видно, что реплика у проекта не единственная. Файлы помощников шлют в ту же сессию, каждый под своим именем. Последний ход ждёт следующей реплики или 15 минут без прибавки: до тех пор kept стоит на его начале, а сами строки polis помнит, и следующую часть шлют с next — только новое. Новых строк нет, а kept меньше next — шлите пустую часть с next: первая, что придёт через 15 минут после прибавки, закроет последний ход. Помнит polis до перезапуска; часть не с того байта — отказ SESSION_WRONG_FROM: в нём верный next, после перезапуска это kept, а записанное не меняется.',
  type: 'command',
  aggregate: SessionArDef,
  callers: ['user'],
  visible: true,
  policy: allowAll,
  calls: [ListOpenProjectsUcDef],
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
        'Сколько ходов этой части записано каждому проекту, по каталогу; проекта нет — ему ничего. Чья это работа по записи агента, решает разбор',
      ),
    ),
    // В журнале чужому имени не место, как и пути.
    unknown: v.pipe(
      F.secret(v.array(v.string())),
      v.description(
        'Названные клиентом и агентом проекты, которых среди открытых нет: каталог считается чужим, слова такой записи — обычными словами агента. Пусто — все известны',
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

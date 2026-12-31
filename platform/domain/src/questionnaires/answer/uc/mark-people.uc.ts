import { actionInput } from '@polis/kernel';
import { F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { RoundErrors } from '../../round/round.errors';
import { areUnique } from '../../round/round-sheet';
import { AnswerArDef } from '../answer.ar';
import { AnswerErrors } from '../answer.errors';
import { AnswerPolicy } from '../answer.policy';
import { AnswerFields } from '../answer.state';
import { CourseVo } from '../answer-course';

const MARK_PEOPLE = {
  name: 'markPeople',
  label: 'Отметить, о ком скажу',
  description:
    'Человек решает, о ком скажет в части с pick, из приложения, которое круг открыло; из другого — ACCESS_DENIED. Вызов несёт весь список, поэтому повтор безвреден; пустой — «никого», и это тоже решение. Вопросы о человеке появляются в steps после отметки, в порядке списка; сняли её — снято и сказанное о нём. Кого нет в списке части, можно отметить, только если она разрешает добавлять, canAdd, и сервис людей его знает. До конца круга отмеченных видит только он сам. Ответ — ход. Сервис людей не ответил о добавленном — SERVICE_UNAVAILABLE, где service — user: ничего не записано, повторить можно.',
  type: 'command',
  aggregate: AnswerArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: AnswerPolicy.rules.isPerson,
  rules: [],
  input: actionInput({
    askedId: AnswerFields.askedId,
    part: AnswerFields.part,
    personIds: v.pipe(
      F.sensitive(
        v.pipe(
          v.array(F.uuid('человека')),
          v.check((ids) => areUnique(ids), 'Человек в списке — один раз'),
        ),
      ),
      v.description('О ком скажет, весь список; пусто — ни о ком'),
    ),
  }),
  output: CourseVo,
  errors: [
    AnswerErrors.NOT_ASKED,
    RoundErrors.CLOSED,
    AnswerErrors.FINISHED,
    AnswerErrors.OFF_PATH,
    AnswerErrors.CANNOT_ADD,
    AnswerErrors.PERSON_UNKNOWN,
  ],
  emits: [],
} as const;

export const MarkPeopleUcDef = UseCaseDef.define({
  ...MARK_PEOPLE,
  calls: [GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalMarkPeopleUcDef = UseCaseDef.define(MARK_PEOPLE);

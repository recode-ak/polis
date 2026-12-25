import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { SessionArDef } from '../session.ar';
import { WorkFields } from '../session.state';

/** Только системе: людям работу показывает «Труд». */
export const ListParsedWorkUcDef = UseCaseDef.define({
  name: 'listParsedWork',
  label: 'Разобранное, но не записанное',
  description:
    'Разобранные куски всех сессий, которых «Труд» ещё не записал: чья работа, какого проекта и стадии, если её назвал агент, ходы со временем, что сделано словами модели и что вырезано. Слов самой сессии здесь нет. Кусок отдаётся снова и снова, пока запись не подтвердят, и ещё раз, если поправилось время его ходов: пришла следующая реплика сессии.',
  type: 'query',
  aggregate: SessionArDef,
  callers: ['system'],
  policy: allowAll,
  input: actionInput({}),
  output: v.array(v.strictObject(WorkFields)),
  errors: [],
});

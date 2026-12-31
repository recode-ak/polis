import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { CourseVo } from '../../answer/answer-course';
import { RoundArDef } from '../round.ar';
import { RoundFields } from '../round.state';

/** Право — подпись: приложение видит только свои круги. */
const LIST_ROUND_PROGRESS = {
  name: 'listRoundProgress',
  label: 'Ход открытых кругов',
  description:
    'Все открытые круги того приложения, которое спрашивает, и ход каждого спрошенного: начал ли, закончил ли, когда сохранял последний раз, сколько ему осталось. Нужно, чтобы напоминать: один вызов на все круги. Не начал — lastSavedAt нет, считай от openedAt. Закончил — left: 0, а lastSavedAt — день «Готово»: правка и стирание после него здесь не видны. Имя берётся из подписи, без неё — ACCESS_DENIED; чужих кругов в ответе нет. Срок вышел или круг закрыт — его здесь нет. Самих ответов нет: до конца круга их видит только сказавший.',
  type: 'query',
  aggregate: RoundArDef,
  callers: ['system'],
  visible: true,
  policy: allowAll,
  input: actionInput({}),
  output: v.object({
    items: v.pipe(
      v.array(
        v.object({
          roundId: RoundFields.roundId,
          polisId: RoundFields.polisId,
          occasion: RoundFields.occasion,
          refs: RoundFields.refs,
          personal: RoundFields.personal,
          openedAt: RoundFields.openedAt,
          expiresAt: RoundFields.expiresAt,
          imported: RoundFields.imported,
          asked: v.pipe(
            v.array(
              v.object({
                askedId: RoundFields.asked.askedId,
                personId: RoundFields.asked.personId,
                state: CourseVo.entries.state,
                lastSavedAt: CourseVo.entries.lastSavedAt,
                left: CourseVo.entries.left,
              }),
            ),
            v.description('Каждый спрошенный, как их назвало приложение'),
          ),
        }),
      ),
      v.description('Открытые круги, от ранних'),
    ),
  }),
  errors: [],
} as const;

export const ListRoundProgressUcDef = UseCaseDef.define(LIST_ROUND_PROGRESS);

/** Та же операция в договоре для других приложений. */
export const ExternalListRoundProgressUcDef =
  UseCaseDef.define(LIST_ROUND_PROGRESS);

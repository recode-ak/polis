import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import {
  AnswerFields,
  PreviousAtVo,
  SaidAtVo,
} from '../../answer/answer.state';
import { RoundArDef } from '../round.ar';
import { RoundErrors } from '../round.errors';
import { OwnWordVo, RoundFields } from '../round.state';

/** Открыто всем, и гостю: ответ от читателя не зависит. */
const GET_ROUND = {
  name: 'getRound',
  label: 'Круг целиком',
  description:
    'Один круг: повод, листы вопросов, сколько людей спросили и сколько сказало хоть что-то. Пока круг открыт, больше ничего: ни слов, ни кого спросили, ни кто закончил. Закрыт — ещё чем и когда кончился, каждый спрошенный и его ответы. Исправленное и стёртое после «Готово» остаётся рядом, в previous, с днём; at у сказанного — с какого дня оно, нет — с finishedAt; дни правки и стирания — revisedAt, erasedAt; стёр — said пуст. Свои слова тех, о ком сказали, — ownWords, тоже с прежними. Не закончил — его слов нет: черновик не открывается; пропуски не показываются. Отвечает всем одинаково, и гостю; у персонального круга — personal: слова показывай только тем, кому они назначены.',
  type: 'query',
  aggregate: RoundArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  input: actionInput({ roundId: RoundFields.roundId }),
  output: v.object({
    roundId: RoundFields.roundId,
    app: RoundFields.app,
    polisId: RoundFields.polisId,
    occasion: RoundFields.occasion,
    refs: RoundFields.refs,
    personal: RoundFields.personal,
    openedAt: RoundFields.openedAt,
    expiresAt: RoundFields.expiresAt,
    sheets: RoundFields.sheets,
    asked: F.int('Сколько людей спросили'),
    answered: F.int(
      'Сколько из них сказало хоть что-то к «Готово»; правка и стирание счёта не меняют',
    ),
    closed: RoundFields.closed,
    answers: v.pipe(
      v.optional(
        v.array(
          v.object({
            ...RoundFields.asked,
            finishedAt: v.pipe(
              v.optional(F.timestamp('«Готово»')),
              v.description('Когда закончил; нет — не закончил'),
            ),
            answered: F.boolean(
              'Сказал ли хоть что-то к «Готово»: правка и стирание этого не меняют',
            ),
            said: v.pipe(
              F.sensitive(v.array(SaidAtVo)),
              v.description('Что сказано, в порядке вопросов'),
            ),
            previous: v.pipe(
              F.sensitive(v.optional(v.array(PreviousAtVo))),
              v.description(
                'Что говорил прежде, по дням: исправленное и стёртое; нет — не менял',
              ),
            ),
            revisedAt: AnswerFields.revisedAt,
            erasedAt: AnswerFields.erasedAt,
          }),
        ),
      ),
      v.description('Каждый спрошенный и его ответ; нет — круг открыт'),
    ),
    ownWords: v.pipe(
      v.optional(F.sensitive(v.array(OwnWordVo))),
      v.description(
        'Что сказали о круге те, о ком в нём говорили. Нет — круг открыт',
      ),
    ),
    imported: RoundFields.imported,
  }),
  errors: [RoundErrors.NOT_FOUND],
} as const;

export const GetRoundUcDef = UseCaseDef.define(GET_ROUND);

/** Та же операция в договоре для других приложений. */
export const ExternalGetRoundUcDef = UseCaseDef.define(GET_ROUND);

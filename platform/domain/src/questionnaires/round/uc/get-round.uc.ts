import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { SaidAtVo } from '../../answer/answer.state';
import { RoundArDef } from '../round.ar';
import { RoundErrors } from '../round.errors';
import { RoundFields } from '../round.state';

/** Открыто всем, и гостю: ответ от читателя не зависит. */
const GET_ROUND = {
  name: 'getRound',
  label: 'Круг целиком',
  description:
    'Один круг: повод, листы вопросов, сколько людей спросили и сколько сказало хоть что-то. Пока круг открыт, больше ничего: ни слов, ни кого спросили, ни кто закончил. Закрыт — ещё чем и когда кончился, каждый спрошенный и его ответы. Не закончил — его слов нет: черновик не открывается; пропуски не показываются. Отвечает всем одинаково, и гостю.',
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
    openedAt: RoundFields.openedAt,
    expiresAt: RoundFields.expiresAt,
    sheets: RoundFields.sheets,
    asked: F.int('Сколько людей спросили'),
    answered: F.int('Сколько из них сказало хоть что-то'),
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
            answered: F.boolean('Сказал ли хоть что-то'),
            said: v.pipe(
              F.sensitive(v.array(SaidAtVo)),
              v.description('Что сказано, в порядке вопросов'),
            ),
          }),
        ),
      ),
      v.description('Каждый спрошенный и его ответ; нет — круг открыт'),
    ),
    ownWords: v.pipe(
      v.optional(
        v.array(
          v.object({
            personId: F.uuid('того, о ком спрашивали'),
            text: F.sensitive(F.string('Его слово')),
            at: F.timestamp('слова'),
          }),
        ),
      ),
      v.description(
        'Что сказали о круге те, о ком спрашивали; пока не работает и всегда пусто. Нет — круг открыт',
      ),
    ),
    imported: v.pipe(
      v.optional(v.literal(true)),
      v.description('Круг перенесён из приложения; нет — открыт здесь'),
    ),
  }),
  errors: [RoundErrors.NOT_FOUND],
} as const;

export const GetRoundUcDef = UseCaseDef.define(GET_ROUND);

/** Та же операция в договоре для других приложений. */
export const ExternalGetRoundUcDef = UseCaseDef.define(GET_ROUND);

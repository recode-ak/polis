import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import {
  CloseAppTaskUcDef,
  OpenAppTaskUcDef,
} from '../../../projects/contract';
import { RoundArDef } from '../round.ar';
import { RoundErrors } from '../round.errors';
import { OpenRoundInput } from '../round.state';

/** Право — хозяин полиса: его проверяет сама операция. */
const OPEN_ROUND = {
  name: 'openRound',
  label: 'Открыть круг',
  description:
    'Приложение, которое ведёт полис, спрашивает нескольких людей об одном поводе. Имя приложения берётся из подписи; прочим — ACCESS_DENIED; человек за вызовом не мешает. Каждому спрошенному polis открывает задачу в «Текущих» полиса с ключом askedId, а с «Готово» закрывает её сам. Состоят ли люди в полисе, не проверяется. Повтор узнаётся по roundId: совпали приложение, полис, вид и ключ повода — это тот же круг, opened: false; верна первая запись, новые листы, слова и люди не читаются. Не ответил, ответил отказом сети или SERVER_INTERNAL — исход неизвестен: повторяй тот же вызов до успеха, повтор безопасен; любой другой отказ значит, что ничего не записано. Записан круг — недостающие задачи polis откроет сам, обычно в пределах минуты. Повтор, когда полис уже закрыт или его ведёт другое приложение, задач не открывает. Кончится круг последним «Готово», в миг expiresAt или по closeRound; тогда придёт весть closed. Срок уже прошёл — круг запишется и сразу будет закрыт. Вопросы, подписи и список спрошенных потом не меняются. Ответы откроются всем; personal: true помечает их персональными: polis отдаёт их вместе с меткой, а кому показать, решает приложение. Поставить метку можно только здесь, снять нельзя. Секретов и чужих тайн в вопросах не писать.',
  type: 'command',
  aggregate: RoundArDef,
  callers: ['system'],
  visible: true,
  policy: allowAll,
  rules: [],
  input: OpenRoundInput,
  output: v.object({
    opened: F.boolean('Открыт сейчас; false — уже был'),
  }),
  errors: [PolisErrors.NOT_FOUND, PolisErrors.CLOSED, RoundErrors.ID_TAKEN],
  emits: [],
} as const;

export const OpenRoundUcDef = UseCaseDef.define({
  ...OPEN_ROUND,
  calls: [GetPolisUcDef, OpenAppTaskUcDef, CloseAppTaskUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalOpenRoundUcDef = UseCaseDef.define(OPEN_ROUND);

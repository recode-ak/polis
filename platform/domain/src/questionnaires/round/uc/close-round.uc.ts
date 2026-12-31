import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { CloseAppTaskUcDef } from '../../../projects/contract';
import { RoundArDef } from '../round.ar';
import { RoundErrors } from '../round.errors';
import { CloseReason, RoundFields } from '../round.state';
import { RoundNoticeEvents } from '../round-notice.events';

/** Право — приложение, открывшее круг: его проверяет сама операция. */
const CLOSE_ROUND = {
  name: 'closeRound',
  label: 'Закрыть круг',
  description:
    'Приложение закрывает свой круг раньше срока: повод отпал. Имя берётся из подписи; прочим — ACCESS_DENIED; человек за вызовом не мешает. Ответы закончивших видны всем, приложению уходит весть closed, задачи остальных polis снимает исходом cancelled. Причину увидят все: чужих тайн в ней не писать. Круг уже кончился, и по сроку тоже, — closed: false, прежний конец остаётся. SERVER_INTERNAL — исход неизвестен: повтори, повтор безопасен.',
  type: 'command',
  aggregate: RoundArDef,
  callers: ['system'],
  visible: true,
  policy: allowAll,
  rules: [],
  input: actionInput({ roundId: RoundFields.roundId, reason: CloseReason }),
  output: v.object({
    closed: F.boolean('Закрыт сейчас; false — кончился раньше'),
  }),
  errors: [RoundErrors.NOT_FOUND],
  emits: [RoundNoticeEvents.closed],
} as const;

export const CloseRoundUcDef = UseCaseDef.define({
  ...CLOSE_ROUND,
  calls: [CloseAppTaskUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalCloseRoundUcDef = UseCaseDef.define(CLOSE_ROUND);

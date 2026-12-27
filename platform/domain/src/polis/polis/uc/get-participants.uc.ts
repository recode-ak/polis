import { actionInput, HappenedField, PersonVo } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisFields, PolisState } from '../polis.state';

/** Как — текст: приложение на прежнем теге прочтёт и то, чего не знает. */
const step = (label: string, how: string) =>
  v.object({
    at: F.timestamp(`записи ${label}`),
    how: v.pipe(v.string(), v.description(`${how}; могут появиться новые`)),
    basis: v.pipe(
      v.optional(PolisFields.basis),
      v.description('Причина; нет — не названа'),
    ),
    happened: HappenedField,
  });

/** Открыто всем, и гостю. */
const GET_PARTICIPANTS = {
  name: 'getParticipants',
  label: 'Участники полиса',
  description:
    'Все участники полиса, и ушедшие, в порядке первого прихода: периоды с днями и причинами, как пришёл и как закончил, итог с днём и автором. Последний период без `gone` — человек участник сейчас. Прежние итоги и кто записал каждую перемену — в истории полиса. Членов здесь нет, кроме тех, кто был участником раньше.',
  type: 'query',
  aggregate: PolisArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  input: actionInput({ polisId: PolisState.entries.uuid }),
  output: v.object({
    participants: v.pipe(
      v.array(
        v.object({
          person: PersonVo,
          periods: v.pipe(
            v.array(
              v.object({
                periodId: PolisFields.periodId,
                came: v.pipe(
                  step(
                    'прихода',
                    'joined — вступил сам, added — добавили: организатор или приложение-хозяин',
                  ),
                  v.description('Начало периода'),
                ),
                gone: v.pipe(
                  v.optional(
                    step(
                      'конца',
                      'left — ушёл сам, ended — прекратили: организатор или приложение-хозяин, accepted — принят в члены',
                    ),
                  ),
                  v.description('Конец периода; нет — участник сейчас'),
                ),
              }),
            ),
            v.description('Периоды в порядке записи: от старого к новому'),
          ),
          outcome: v.pipe(
            v.optional(
              v.object({
                text: PolisFields.outcome,
                at: F.timestamp('итога'),
                by: v.pipe(
                  v.optional(PersonVo),
                  v.description('Кто назвал; нет — приложение `app`'),
                ),
                app: v.pipe(
                  v.optional(v.string()),
                  v.description(
                    'Приложение, назвавшее итог само; нет — назвал человек',
                  ),
                ),
                happened: HappenedField,
              }),
            ),
            v.description('Итог сейчас: слова, день и автор; нет — не назван'),
          ),
        }),
      ),
      v.description('Участники, и ушедшие; пусто — никого не было'),
    ),
  }),
  errors: [PolisErrors.NOT_FOUND],
} as const;

export const GetParticipantsUcDef = UseCaseDef.define({
  ...GET_PARTICIPANTS,
  calls: [GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalGetParticipantsUcDef = UseCaseDef.define(GET_PARTICIPANTS);

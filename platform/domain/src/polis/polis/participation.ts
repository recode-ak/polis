import { HappenedField, PersonVo } from '@polis/kernel';
import { F } from 'dmg-core';
import * as v from 'valibot';
import { PolisFields } from './polis.state';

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

/** Что об участии говорят и полис, и сам человек: периоды и итог. */
export const ParticipationFields = {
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
};

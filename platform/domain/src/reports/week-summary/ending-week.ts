import { F } from 'dmg-core';
import * as v from 'valibot';

/** Неделя, которую кончает этот день: по ней ждут, чтобы послать оба разом. */
export const EndingWeekVo = v.object({
  weekId: v.pipe(
    F.uuid('отчёта за неделю'),
    v.description('Известен заранее: с ним отчёт появится в listWeeks'),
  ),
  from: v.pipe(F.day('Первый день'), v.description('Первый день, ГГГГ-ММ-ДД')),
  to: v.pipe(
    F.day('Последний день'),
    v.description('Последний день, он же day'),
  ),
  gatherAt: v.pipe(
    v.optional(F.timestamp('когда неделю соберут')),
    v.description('Когда неделю соберут; нет — она уже обработана'),
  ),
  waitUntil: v.pipe(
    v.optional(F.timestamp('до какого ждать неделю')),
    v.description(
      'Дольше ждать нет смысла: показывай день один, неделю — потом; нет — она уже обработана',
    ),
  ),
});
export type EndingWeek = v.InferOutput<typeof EndingWeekVo>;

/** Поле `week` у итога компании и в вести о нём. */
export const EndingWeekField = v.pipe(
  v.optional(EndingWeekVo),
  v.description(
    'Какую неделю кончает этот день, у итога самой компании; нет — он не последний. Готова ли она, говорит listWeeks: pending нет — готова',
  ),
);

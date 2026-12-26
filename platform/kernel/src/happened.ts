import { F, type Timestamp } from 'dmg-core';
import * as v from 'valibot';

const DAY = {
  day: F.day('события: когда оно случилось на самом деле'),
  approximate: v.pipe(
    v.optional(F.boolean('День примерный')),
    v.description('День примерный; нет — точный'),
  ),
};
const Imported = F.boolean(
  'Перенесено из прошлого: `by` или `app` записи — кто перенёс, а кто сделал это тогда, неизвестно',
);
const IMPORTED = {
  imported: v.pipe(
    v.optional(Imported),
    v.description(
      'Перенесено из прошлого: `by` или `app` записи — кто перенёс, а кто сделал это тогда, неизвестно; нет — записали позже, чем случилось',
    ),
  ),
};

/**
 * День события рядом с днём записи: приложение-хозяин дослало перемену позже
 * или перенесло прошлое. Нет — случилось в день записи.
 */
export type Happened = {
  readonly day: string;
  readonly approximate?: boolean;
  readonly imported?: boolean;
};

const ABOUT =
  'Когда это случилось, если записали позже: `at` — день записи; нет — в день записи и случилось';

/** В состоянии: поле другой версии — отказ, а не тихое стирание. */
export const HappenedVo = v.pipe(
  v.strictObject({ ...DAY, ...IMPORTED }),
  v.description(ABOUT),
);

/** В событиях и ответах. */
export const HappenedField = v.pipe(
  v.optional(v.object({ ...DAY, ...IMPORTED })),
  v.description(ABOUT),
);

/** На входе: опоздавшее о самом себе — переносить некому, автор известен. */
export const LateInput = v.pipe(
  v.strictObject(DAY),
  v.description(
    'Когда это случилось, если отправлено позже; называет только приложение-хозяин',
  ),
);

/** На входе: и опоздавшее, и перенесённое. */
export const LateOrImportedInput = v.pipe(
  v.strictObject({ ...DAY, ...IMPORTED }),
  v.description(
    'Когда это случилось, если отправлено позже или перенесено; называет только приложение-хозяин',
  ),
);

/** На входе: только перенесённое. */
export const ImportedInput = v.pipe(
  v.strictObject({
    ...DAY,
    imported: v.pipe(v.literal(true), v.description('Перенесено из прошлого')),
  }),
  v.description(
    'Прошлое переносят: когда это случилось; называет только приложение-хозяин',
  ),
);

/** День события; не назван — день записи, по UTC: пояса у дня нет. */
export const dayOf = ({
  at,
  happened,
}: {
  readonly at: Timestamp;
  readonly happened?: Happened;
}): string => happened?.day ?? new Date(at).toISOString().slice(0, 10);

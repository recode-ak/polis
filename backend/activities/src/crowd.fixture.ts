import { ActivityAr } from '@polis/domain/activities';
import { expectOk, testUuid } from 'dmg-core/testing';

/**
 * Толпа для счёта: мероприятия по тридцать человек, которых звали, которые
 * пришли сами, отмечались и говорили «меня не было» как попало. Числа в каждом
 * прогоне те же.
 */
const PEOPLE = 30;
const pool = (name: string, count: number) =>
  Array.from({ length: count }, (_, at) => testUuid(`${name}-${at}`));
export const [persons, polises] = [pool('person', 300), pool('polis', 10)];
const [ANYONE] = pool('author', 1);
const KINDS = ['review', 'pair', 'talk'];
const ROLES = [
  { code: 'peer', label: 'прошёл шаг' },
  { code: 'mentor', label: 'ментор' },
  { code: 'peer', label: 'дошёл до шага' },
];
export const CROWD_T0 = Date.UTC(2026, 11, 1);
export const MINUTE = 60_000;
let seed = 20_270_111;
/** Те же числа в каждом прогоне. */
const roll = (sides: number) => {
  seed = (seed * 48_271) % 2_147_483_647;
  return seed % sides;
};
const pick = <T>(all: readonly T[]) => all[roll(all.length)] as T;

/** Мероприятие по счёту: чем больше номер, тем позже заведено. */
export function crowded(at: number): ActivityAr {
  const openedAt = CROWD_T0 + at * MINUTE;
  const from = roll(persons.length);
  const crowd = Array.from(
    { length: PEOPLE },
    (_, no) => persons[(from + no * 7) % persons.length] as string,
  );
  const activity = expectOk(
    ActivityAr.create(
      {
        ...{ uuid: testUuid(`a-${at}`), app: 'open-school', title: 'Код' },
        ...{ about: { kind: 'project', id: testUuid('goal') } },
        ...{ polisId: pick(polises), kind: pick(KINDS) },
        // Последние пятеро придут сами.
        people: crowd.slice(0, -5).map((personId) => ({
          ...{ personId, as: pick(ROLES) },
        })),
      } as never,
      { at: openedAt, by: ANYONE },
    ),
  );
  for (const personId of crowd) {
    for (let step = roll(5); step > 0; step -= 1) {
      const now = { at: openedAt + (10 - step) * MINUTE };
      const by = roll(2) ? personId : pick([ANYONE, undefined]);
      if (roll(5) === 0) {
        activity.sayAbsent({ ...now, by: personId });
        continue;
      }
      const state = pick(['taken', 'done', 'again', 'declined'] as const);
      expectOk(
        activity.mark({ personId, state, as: pick(ROLES) }, { ...now, by }),
      );
    }
  }
  const outcome = pick(['done', 'failed', 'cancelled', undefined] as const);
  if (outcome) {
    expectOk(activity.close({ outcome }, { at: openedAt + 60 * MINUTE }));
  }
  return activity;
}

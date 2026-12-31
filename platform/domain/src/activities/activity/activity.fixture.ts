import type { InputOf } from 'dmg-core';
import { expectOk, testUuid } from 'dmg-core/testing';
import { ActivityAr, type Marking, type OpenActivity } from './activity.ar';
import type { OpenActivityUcDef } from './uc/open-activity.uc';

export const ACTIVITY = testUuid('activity');
export const GOAL = testUuid('goal');
export const POLIS = testUuid('polis');
export const SCHOOL = 'open-school';
/** Зовёт посмотреть свой код. */
export const AUTHOR = testUuid('author');
export const VERA = testUuid('vera');
export const MARK = testUuid('mark');
/** Его не звали. */
export const ALIEN = testUuid('alien');
export const T0 = Date.UTC(2027, 0, 11, 9);
/** Миг через столько минут после открытия. */
export const after = (minutes: number) => T0 + minutes * 60_000;

export const PEER = { code: 'peer', label: 'прошёл шаг' };
export const MENTOR = { code: 'mentor', label: 'ментор' };
export const FINE = { code: 'fine', label: 'Одобрено' };
export const FIX = { code: 'fix', label: 'Есть замечания' };

export const activityInput: InputOf<typeof OpenActivityUcDef> = {
  ...{ activityId: ACTIVITY, about: { kind: 'project', id: GOAL } },
  ...{ kind: 'review', title: 'Посмотри форму заказа' },
  text: 'Смотри проверку полей.\nОстальное готово.',
  link: 'https://github.com/a/b/pull/1',
  ...{ dueAt: after(4320), refs: { step: '7' } },
  people: [
    { personId: VERA, as: PEER },
    { personId: MARK, as: MENTOR },
  ],
};

/** Открытое автором; `said` — чем отличается. */
export function openedActivity(said: Partial<OpenActivity> = {}): ActivityAr {
  const { activityId: uuid, people = [], ...rest } = activityInput;
  const named = { ...rest, people, uuid, app: SCHOOL, polisId: POLIS };
  const made = { ...named, ...said } as OpenActivity;
  return expectOk(ActivityAr.create(made, { at: T0, by: AUTHOR }));
}

/** Человек сам отметился в этот миг; `more` — иначе. */
export const marking = (
  state: Marking['state'],
  minutes: number,
  more: Partial<Marking> = {},
): Marking => ({ personId: VERA, state, at: after(minutes), ...more });

/** «Сейчас» у тестов отметок: позже любого названного мига. */
export const NOW = after(1000);

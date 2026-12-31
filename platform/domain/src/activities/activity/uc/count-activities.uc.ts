import { actionInput, idsOf, namedUpTo } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ActivityArDef } from '../activity.ar';
import { ActivityFields } from '../activity.state';

/** Открыто всем, и гостю: ответ от читателя не зависит. */
const COUNT_ACTIVITIES = {
  name: 'countActivities',
  label: 'Счёт мероприятий',
  description:
    'Сколько раз каждого из названных людей звали, сколько он взял и сделал: строка на человека, вид и роль. Нет таких мероприятий — нет и строки, поэтому человека без строк считай нулём сам. taken и done — из приглашений, и каждое мероприятие считается раз, сколько бы отметок в нём ни было; done не снимается, если просят снова или человек потом отказался. Доля — done / invited. uninvited — сделал, хотя не звали; незваный, что взял и не сделал, не считается нигде. Не входят отменённые мероприятия и те, где человек сейчас absent; не состоявшиеся и из закрытых полисов входят. Условия действуют вместе, внутри списка годится любое; пустой список не подходит никому, поля нет — не отбираем. Роль узнаётся по коду; подписи разошлись — та, что в мероприятии, заведённом последним. Счёт — на миг чтения. Отвечает всем одинаково, и гостю. Имён людей нет, только id.',
  type: 'query',
  aggregate: ActivityArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  input: actionInput({
    personIds: v.pipe(
      namedUpTo(ActivityFields.personId),
      v.description('О ком, до 100; назван дважды — строки те же'),
    ),
    polisIds: v.pipe(
      idsOf('полиса'),
      v.description('В каких полисах, до 100; нет — во всех'),
    ),
    kinds: v.pipe(
      v.optional(namedUpTo(F.string('Вид'))),
      v.description('Какого вида, до 100; нет — любого'),
    ),
    open: v.pipe(
      v.optional(F.boolean('Открыто ли')),
      v.description(
        'true — открытые, false — законченные; нет — и те и другие',
      ),
    ),
    openedAfter: v.pipe(
      v.optional(F.timestamp('заведения')),
      v.description('Заведены позже этого мига; нет — не отбираем'),
    ),
  }),
  output: v.object({
    items: v.pipe(
      v.array(
        v.object({
          personId: ActivityFields.personId,
          kind: ActivityFields.kind,
          as: ActivityFields.role,
          invited: F.int('Сколько раз звали'),
          taken: F.int('Из них хоть раз взял или сделал'),
          done: F.int('Из них хоть раз сделал'),
          uninvited: F.int('Сделал, хотя не звали'),
        }),
      ),
      v.description('Строки по человеку, виду и коду роли'),
    ),
  }),
  errors: [],
} as const;

export const CountActivitiesUcDef = UseCaseDef.define(COUNT_ACTIVITIES);

/** Та же операция в договоре для других приложений. */
export const ExternalCountActivitiesUcDef = UseCaseDef.define(COUNT_ACTIVITIES);

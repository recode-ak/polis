import {
  actionInput,
  idsOf,
  namedUpTo,
  PageFields,
  pageVo,
} from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ActivityArDef } from '../activity.ar';
import { ActivityFields, ActivityView, PersonStateVo } from '../activity.state';

/** Открыто всем, и гостю: ответ от читателя не зависит. */
const LIST_ACTIVITIES = {
  name: 'listActivities',
  label: 'Мероприятия',
  description:
    'Мероприятия по отбору, каждое целиком, как в getActivity. Условия действуют вместе, внутри списка годится любое; пустой список не подходит никому, поля нет — не отбираем. states — где сейчас кто-то из personIds, а не названы они — кто угодно из списка мероприятия: personIds с одним человеком, states invited, taken, again и open: true — где его зовут или ждут, по всем полисам. Порядок — новые сверху, по заведению. Страница кончается и на мегабайте: короче limit — не значит последняя, иди по next, пока он есть. total и страница — на миг чтения: завели новое между страницами — строка повторится на следующей; с open или states подошедшее раньше могло перестать подходить, и тогда одна пропустится. Нужно ничего не упустить — дочитай до конца и спроси ещё раз. Отвечает всем одинаково, и гостю. Имён людей нет, только id.',
  type: 'query',
  aggregate: ActivityArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  input: actionInput({
    activityIds: v.pipe(
      idsOf('мероприятия'),
      v.description('Какие именно, до 100; нет — любые'),
    ),
    app: v.pipe(
      v.optional(ActivityFields.app),
      v.description('Чьи: имя приложения; нет — всех'),
    ),
    polisIds: v.pipe(
      idsOf('полиса'),
      v.description('В каких полисах, до 100; нет — во всех'),
    ),
    aboutIds: v.pipe(
      idsOf('дела'),
      v.description('У каких проектов, целей и задач, до 100; нет — у любых'),
    ),
    kinds: v.pipe(
      v.optional(namedUpTo(F.string('Вид'))),
      v.description('Какого вида, до 100; нет — любого'),
    ),
    personIds: v.pipe(
      v.optional(namedUpTo(ActivityFields.personId)),
      v.description('Кто в списке — звали или пришёл сам, до 100; нет — любые'),
    ),
    states: v.pipe(
      v.optional(namedUpTo(PersonStateVo)),
      v.description(
        'До 100 состояний: где сейчас кто-то из personIds, а без них — кто угодно; нет — где угодно',
      ),
    ),
    openedBy: v.pipe(
      v.optional(F.uuid('человека')),
      v.description('Кто завёл; нет — кто угодно, и само приложение'),
    ),
    open: v.pipe(
      v.optional(F.boolean('Открыто ли')),
      v.description(
        'true — открытые, false — законченные; нет — и те и другие',
      ),
    ),
    closedAfter: v.pipe(
      v.optional(F.timestamp('конца')),
      v.description('Кончились позже этого мига; нет — не отбираем'),
    ),
    ...PageFields,
  }),
  output: pageVo(ActivityView, 'Мероприятия, новые сверху'),
  errors: [],
} as const;

export const ListActivitiesUcDef = UseCaseDef.define(LIST_ACTIVITIES);

/** Та же операция в договоре для других приложений. */
export const ExternalListActivitiesUcDef = UseCaseDef.define(LIST_ACTIVITIES);

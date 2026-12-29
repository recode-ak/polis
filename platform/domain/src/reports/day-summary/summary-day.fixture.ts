import { err, ok, type Result } from 'dmg-core';
import { expectOk, testUuid } from 'dmg-core/testing';
import { NearestMark } from '../reporting-mark/nearest-mark';
import { ReportingMarkAr } from '../reporting-mark/reporting-mark.ar';
import type { ComposedSummary } from './day-summary.state';
import { SummaryDay } from './summary-day';
import {
  type DayRecord,
  type Place,
  type PlaceRef,
  placeIdOf,
} from './summary-place';

export const ANN = 'p-ann';
export const BORIS = 'p-boris';
export const VERA = 'p-vera';

/** 11 января 2027, UTC. */
export const clock = (hour: number, minute = 0) =>
  Date.UTC(2027, 0, 11, hour, minute);

export const polis = (
  polisId: string,
  kind: Exclude<Place['kind'], 'goal'>,
  name: string,
  parentId?: string,
): Place => ({ polisId, kind, name, parentId });

/** Цель полиса; у вложенной названа и внешняя. */
export const goal = (
  goalId: string,
  name: string,
  polisId: string,
  parentId = polisId,
): Place => ({ polisId, goalId, kind: 'goal', name, parentId });

/** Человек работал с агентом. */
export const work = (
  id: string,
  { polisId, goalId }: PlaceRef,
  at: number,
  said: Partial<DayRecord> & { readonly text: string },
): DayRecord => ({ ...{ id, kind: 'work', polisId, goalId, at }, ...said });

const CO = polis('co', 'company', 'Мастерская');
const DEP = polis('dep', 'department', 'Поддержка', 'co');
export const SITE = polis('site', 'project', 'Сайт клуба', 'co');
export const PAY = goal('pay', 'Оплата', 'site');
export const REFUND = goal('refund', 'Возврат денег', 'site', 'pay');
const TEXTS = goal('texts', 'Тексты', 'site');
export const FLOW = polis('flow', 'project', 'Поток 7', 'co');
const LESSON = goal('flow-goal', 'Урок 3', 'flow');

export const LONG = `Перебрали заявки за месяц. ${'Проверили ещё одну группу заявок, причина та же. '.repeat(20)}`;

/** Обычный день: дела на всех уровнях, вложенная цель, школа, тихое место. */
export const PLACES: readonly Place[] = [
  ...[CO, DEP, SITE, PAY, REFUND, TEXTS, FLOW, LESSON],
  goal('quiet', 'Склад', 'dep'),
];
export const RECORDS: readonly DayRecord[] = [
  work('w1', PAY, clock(6), {
    ...{ personId: ANN, topic: 'Оплата картой' },
    text: 'Взнос можно заплатить картой на проверочной странице',
    blocker: 'Банк не прислал боевые ключи',
  }),
  work('w2', PAY, clock(8), {
    ...{ personId: BORIS, topic: 'Чеки', text: 'Чек приходит на почту' },
    blocker: 'Нет образца чека',
  }),
  work('w3', PAY, clock(9), {
    ...{ personId: BORIS, topic: 'чеки', text: 'Образец чека получили' },
  }),
  {
    ...work('t1', REFUND, clock(10), { personId: ANN, text: 'Правила готовы' }),
    kind: 'task',
  },
  {
    ...work('r1', TEXTS, clock(11), { personId: VERA, text: 'Переписала' }),
    kind: 'report',
  },
  {
    ...work('r2', DEP, clock(12), { personId: VERA, text: LONG }),
    kind: 'report',
  },
  {
    ...work('s1', FLOW, clock(13), { app: 'school', text: 'Прошли урок 3' }),
    ...{ kind: 'report', people: [{ personId: BORIS, text: 'Сдал работу' }] },
  },
  {
    ...work('s2', LESSON, clock(13, 5), { text: 'Сдал работу по уроку 3' }),
    ...{ kind: 'report', app: 'school', personId: BORIS },
  },
  work('w4', LESSON, clock(14), { personId: ANN, text: 'Уточнила задание' }),
];

const SHOP = polis('shop', 'project', 'Витрина', 'co');
export const ORDER = goal('order', 'Заказ', 'shop');
export const STAFF = goal('staff', 'Кабинет пекаря', 'shop');
const MAIL = polis('mail', 'project', 'Рассылка', 'co');

/**
 * День помех: снятая под другой темой, повтор, согласие на чужой выпуск и
 * выпуск другого письма в том же деле.
 */
export const HARD_PLACES: readonly Place[] = [
  polis('co', 'company', 'Пекарня'),
  ...[SHOP, ORDER, STAFF, MAIL],
];
export const HARD_RECORDS: readonly DayRecord[] = [
  work('h1', ORDER, clock(5), {
    ...{ personId: ANN, topic: 'Корзина', text: 'Корзина готова' },
    blocker: 'Без согласия на выпуск корзину не отдать покупателям',
  }),
  work('h2', ORDER, clock(7), {
    ...{ personId: ANN, topic: 'Оплата', text: 'Оплата картой готова' },
    blocker: 'Банк не дал боевые ключи, платить картой нельзя',
  }),
  work('h3', ORDER, clock(9), {
    ...{ personId: BORIS, topic: 'Приём денег', text: 'Проверили возврат' },
    blocker: 'Приём карт стоит: ждём ключи от банка',
  }),
  work('h4', ORDER, clock(13), {
    ...{ personId: BORIS, topic: 'Выпуск витрины' },
    text: 'Согласие получили, витрина вышла',
  }),
  work('h5', STAFF, clock(10), {
    ...{ personId: ANN, topic: 'Печать заказа', text: 'Решили печатать' },
    blocker: 'Принтер не привезли, печатать не на чем',
  }),
  work('h6', STAFF, clock(11, 30), {
    ...{ personId: BORIS, topic: 'Выпуск кабинета', text: 'Вход готов' },
    blocker: 'Без согласия на выпуск кабинет пекарям не отдать',
  }),
  work('h7', MAIL, clock(8), {
    ...{ personId: BORIS, topic: 'Письмо о скидках', text: 'Написали' },
    blocker: 'Письмо о скидках не разослать, пока его не выпустят',
  }),
  work('h8', MAIL, clock(12), {
    ...{ personId: BORIS, topic: 'Часы работы' },
    text: 'Письмо о праздничных часах вышло',
  }),
];

type Numbered = { readonly no: string; readonly text: string };
/** Что ушло модели об одном месте. */
export type Sent = {
  readonly place: {
    readonly name: string;
    readonly within: readonly string[];
    readonly result: string;
    readonly peopleLimit: number;
  };
  readonly records: readonly (Numbered & {
    readonly at: string;
    readonly who: readonly string[];
  })[];
  readonly inside: readonly {
    readonly name: string;
    readonly text: string;
    readonly people: readonly { readonly who: string }[];
  }[];
  readonly blockers: readonly Numbered[];
  readonly later: readonly (Numbered & { readonly at: string })[];
};
export type Ask = (sent: Sent) => Result<unknown, string>;

/** Поддельная модель: склеивает начала записей, помех не снимает. */
export const retell: Ask = ({ records, inside }) =>
  ok({
    text: [...records, ...inside].map((r) => r.text.slice(0, 80)).join('; '),
    people: records.flatMap(({ who }) =>
      who.map((who) => ({ who, text: 'Работал' })),
    ),
    drop: [],
  });

export const silent: Ask = () => err('нет ответа');

/** Модель сказала одно и то же обо всём. */
export const always =
  (value: unknown): Ask =>
  () =>
    ok(value);

type Passed = {
  readonly ready?: ReadonlyMap<string, ComposedSummary>;
  readonly giveUp?: boolean;
  readonly timeZone?: string;
  /** Помеченные места: id цели или полиса. */
  readonly marked?: readonly string[];
};

/** Метки на этих местах; дерево — из самих мест, а id меток — настоящие. */
export function marksOn(places: readonly Place[], marked: readonly string[]) {
  const real = ({ polisId, goalId }: PlaceRef): PlaceRef => ({
    polisId: testUuid(polisId),
    goalId: goalId && testUuid(goalId),
  });
  const parent = ({ parentId }: Place) => parentId && testUuid(parentId);
  const marks = new NearestMark(
    places
      .filter(({ goalId }) => !goalId)
      .map((place) => ({ ...real(place), parentId: parent(place) })),
    places
      .filter(({ goalId }) => goalId)
      .map((place) => ({
        ...{ projectId: testUuid(placeIdOf(place)), goalId: parent(place) },
        polisId: testUuid(place.polisId),
      })),
    marked.map((id) =>
      expectOk(
        ReportingMarkAr.create(
          { uuid: testUuid(id), mark: 'auto' },
          testUuid(ANN),
          0,
        ),
      ),
    ),
  );
  return {
    of: (place: PlaceRef) => marks.of(real(place)),
    isHere: (place: PlaceRef) => marks.isHere(real(place)),
  };
}

/** Собирает день целиком, как задание, только без хранилища. */
export function compose(
  places: readonly Place[],
  records: readonly DayRecord[],
  ask: Ask = retell,
  {
    ready = new Map(),
    giveUp = false,
    timeZone = 'Asia/Oral',
    marked = [],
  }: Passed = {},
) {
  const day = new SummaryDay(places, records, timeZone);
  day.mark(marksOn(places, marked));
  const summaries = new Map(ready);
  const reasons = new Map<string, string>();
  const sent = new Map<string, Sent>();
  const raw: string[] = [];
  for (const place of places) {
    const summary = ready.get(placeIdOf(place));
    if (summary) day.keep(place, summary);
  }
  const keep = (place: Place, summary: ComposedSummary) => {
    summaries.set(placeIdOf(place), summary);
    day.keep(place, summary);
  };
  for (const place of day.levels.flat()) {
    const draft = day.draft(place);
    if (!draft) continue;
    if ('summary' in draft) {
      keep(place, draft.summary);
      continue;
    }
    raw.push(draft.question);
    const question = JSON.parse(draft.question) as Sent;
    sent.set(placeIdOf(place), question);
    const said = draft.read(ask(question));
    if (said.ok) keep(place, said.value);
    else if (giveUp) keep(place, draft.listed);
    else {
      reasons.set(placeIdOf(place), said.error);
      day.wait(place);
    }
  }
  return { summaries, reasons, sent, raw, isComplete: day.isComplete };
}

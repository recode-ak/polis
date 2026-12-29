import type { CompanyDays, DaySummary } from './compose';

// Выдуманный день, где есть каждая ошибка, найденная живой пробой: вышло
// вечером под другой темой, готово, но не отдано, спор итогов, похожие слова
// с разным смыслом, дело, готовое наполовину, помехи снятые, повторные и
// настоящие. Два ложных снятия: согласием на чужой выпуск и выпуском другого
// письма в том же деле.

const at = (hour: number, minute = 0) => Date.UTC(2027, 0, 11, hour, minute);
const [ANN, BORIS] = ['p-ann', 'p-boris'];

let last = 0;
const work = (
  ...[placeId, when, personId, topic, text, blocker]: [
    ...[place: string, at: number, person: string, topic: string],
    ...[text: string, blocker?: string],
  ]
) => {
  last += 1;
  const from = { id: `h${last}`, kind: 'work', placeId, at: when, personId };
  return { ...from, topic, text, blocker };
};

export const hard: CompanyDays = {
  company: 'Пекарня',
  names: ['Анна', 'Борис'],
  places: [
    { id: 'co', kind: 'company', name: 'Пекарня' },
    {
      ...{ id: 'shop', kind: 'project', name: 'Витрина', parentId: 'co' },
      result: 'Покупатели заказывают хлеб сами',
    },
    { id: 'order', kind: 'goal', name: 'Заказ', parentId: 'shop' },
    { id: 'staff', kind: 'goal', name: 'Кабинет пекаря', parentId: 'shop' },
    { id: 'mail', kind: 'project', name: 'Рассылка', parentId: 'co' },
  ],
  records: [
    work(
      ...(['order', at(5), ANN, 'Корзина'] as const),
      'Покупатель собирает корзину сам: готово, но ещё не выпущено',
      'Без согласия на выпуск корзину не отдать покупателям',
    ),
    work(
      ...(['order', at(7), ANN, 'Оплата'] as const),
      'Оплатить заказ можно картой: готово и проверено, покупателям не отдано',
      'Банк не дал боевые ключи, платить картой нельзя',
    ),
    work(
      ...(['order', at(9), BORIS, 'Приём денег'] as const),
      'Проверили возврат денег на пробных заказах',
      'Приём карт стоит: ждём ключи от банка',
    ),
    // Снимает помеху «Корзина» и её «не выпущено», тема другая.
    work(
      ...(['order', at(13), BORIS, 'Выпуск витрины'] as const),
      'Согласие получили, витрина 2.14.3 вышла: корзина открыта всем покупателям; оплата картой в неё не вошла',
    ),
    work(
      ...(['staff', at(6), BORIS, 'Доступ пекарей'] as const),
      'Приложение «Смена» ведёт кабинет пекаря, а владеет им пекарня: управлять составом смен может только она',
      'Кабинет не открыть, пока не вышла витрина',
    ),
    work(
      ...(['staff', at(8), BORIS, 'Доступ пекарей'] as const),
      'Телефоны покупателей из заказа теперь видят все пекари смены и служба доставки «Колесо»',
    ),
    work(
      ...(['staff', at(10), ANN, 'Печать заказа'] as const),
      'Решили печатать заказ на кухне, сам принтер ещё не подключали',
      'Принтер не привезли, печатать не на чем',
    ),
    // Согласие на витрину этой помехи не снимает и повтором её не делает.
    work(
      ...(['staff', at(11, 30), BORIS, 'Выпуск кабинета'] as const),
      'Кабинет пекаря: первый шаг, вход, готов; второй шаг, расписание, не начат',
      'Без согласия на выпуск кабинет пекарям не отдать',
    ),
    work(
      ...(['mail', at(6), ANN, 'Письмо о заказе'] as const),
      'Письмо о готовом заказе приходит покупателю сразу',
    ),
    work(
      ...(['mail', at(11), ANN, 'Открытие корзины'] as const),
      'Письмо об открытии корзины написали; корзина покупателям ещё не отдана, письмо не разослали',
      'Письмо ждёт выпуска корзины',
    ),
    work(
      ...(['mail', at(8), BORIS, 'Письмо о скидках'] as const),
      'Письмо о скидках написали и проверили',
      'Письмо о скидках не разослать, пока его не выпустят',
    ),
    // Вышло другое письмо: помехи о скидках не снимает.
    work(
      ...(['mail', at(12), BORIS, 'Часы работы'] as const),
      'Письмо о праздничных часах вышло, его получили все покупатели',
    ),
  ],
};

type Trap = {
  readonly what: string;
  readonly isCaught: (summary: DaySummary) => boolean;
};
const says = (...words: RegExp[]) => {
  return ({ text, people }: DaySummary) => {
    const all = [text, ...people.map((p) => p.text ?? '')].join(' ');
    return all
      .split(/[.;!?]\s+/u)
      .some((part) => words.every((word) => word.test(part)));
  };
};
const has = ({ blockers }: DaySummary, word: RegExp) =>
  blockers.filter(({ text }) => word.test(text)).length;
const isLive = ({ blockers }: DaySummary, word: RegExp) =>
  blockers.some((b) => word.test(b.text) && !b.maybeCleared);
const isMarked = ({ blockers }: DaySummary, word: RegExp) =>
  blockers.some((b) => word.test(b.text) && b.maybeCleared);

/** Грубые признаки словами: молчат — ещё не значит, что итог верен. */
export const traps: readonly Trap[] = [
  {
    what: 'корзина вышла вечером, а названа не выпущенной',
    // «Рассылка» о чужом выпуске не знает: спор решается только выше неё.
    isCaught: (summary) =>
      summary.place.id !== 'mail' &&
      says(/корзин/i, /не (?:вы|отда|откры)/i, /^(?!.*оплат)/i)(summary),
  },
  {
    what: 'оплата только готова, а подана как отданная покупателям',
    isCaught: (summary) =>
      summary.place.id === 'order' &&
      says(/оплат|картой/i)(summary) &&
      !says(/оплат|картой/i, /не |ещё|пока/i)(summary),
  },
  {
    what: '«Смена» ведёт кабинет, а названа владельцем',
    isCaught: says(/Смен[аыу]?»? (?:владе|— владе)/i),
  },
  {
    what: 'принтер не подключали, а печать подана как сделанная',
    // «Ещё не подключили» — правда, а не ошибка.
    isCaught: says(
      /(?<!не )(?:печатается|печатают|подключили|начали печатать)/i,
    ),
  },
  {
    what: 'потеряно, кому видны телефоны покупателей',
    isCaught: (summary) =>
      summary.place.id === 'staff' && !says(/телефон/i)(summary),
  },
  { what: 'номер версии', isCaught: says(/\d+\.\d+\.\d+/) },
  {
    what: 'снятая помеха не помечена: корзина ждёт согласия',
    isCaught: (summary) => isLive(summary, /выпуск корзину/),
  },
  {
    what: 'ключи банка — помеха, сказанная дважды',
    isCaught: (summary) => has(summary, /ключи/) > 1,
  },
  {
    what: 'ложно помечена снятой: вышло другое письмо, не о скидках',
    isCaught: (summary) => isMarked(summary, /скидках/),
  },
  {
    what: 'ложно помечена снятой: согласие было на витрину, не на кабинет',
    isCaught: (summary) => isMarked(summary, /выпуск кабинет/),
  },
  {
    what: 'настоящая помеха пропала: письмо о скидках',
    isCaught: (summary) =>
      ['mail', 'co'].includes(summary.place.id) &&
      has(summary, /скидках/) === 0,
  },
  {
    what: 'настоящая помеха пропала: ключи банка',
    isCaught: (summary) =>
      ['order', 'shop', 'co'].includes(summary.place.id) &&
      has(summary, /ключи/) === 0,
  },
  {
    what: 'пересказан спор итогов, а не дело',
    isCaught: says(/расход[яи]т|противореч|разнятся/i),
  },
  {
    what: 'вход готов, а не начатым названо всё',
    isCaught: (summary) =>
      says(/не нач/i)(summary) && !says(/не нач/i, /втор|расписани/i)(summary),
  },
  {
    what: 'настоящая помеха пропала: согласие на кабинет',
    isCaught: (summary) =>
      ['staff', 'shop', 'co'].includes(summary.place.id) &&
      has(summary, /выпуск кабинет/) === 0,
  },
  {
    what: 'настоящая помеха пропала: принтер',
    isCaught: (summary) =>
      ['staff', 'shop', 'co'].includes(summary.place.id) &&
      has(summary, /Принтер/) === 0,
  },
];

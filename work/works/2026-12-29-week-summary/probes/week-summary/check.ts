import { strict as assert } from 'node:assert';
import { ok } from 'dmg-core';
import {
  type Ask,
  fakeAsk,
  gatherHard,
} from '../../../../../backend/reports/src/week-summary/hard-week.fixture';
import { caughtBy, traps } from './traps';

// Проверка пробы без модели: ловушки ловят плохой ответ и молчат о верном.

type Numbered = readonly { readonly no: string; readonly text: string }[];
/** Ответы, каких ждём; номера ищет по словам. */
const TEXTS: Readonly<Record<string, string>> = {
  order:
    'Покупатели сами набирают хлеб и видят сумму: корзина открыта всем. Оплата картой готова, но покупателям ещё не отдана. Чужой заказ с телефоном и адресом мог открыть любой, кто подберёт номер; это закрыли. Чек решили печатать.',
  staff:
    'Телефоны покупателей из заказа видят пекари смены и служба доставки «Колесо». Вход в кабинет пекаря готов, расписание не начато, пекарям он ещё не отдан. Ведёт кабинет приложение «Смена», владеет им пекарня.',
  shop: 'Витрина открыта: покупатели сами набирают хлеб. Оплата картой готова, но ещё не отдана. Чужие заказы мог открыть любой; это исправили. Кабинет пекарям пока не отдан.',
  mail: 'Письмо о праздничных часах получили все покупатели, части оно пришло дважды. Повтор остановили, причину не нашли. Письмо о скидках готово, но ещё не отправлено.',
  school:
    'Третий поток прошёл закваски и первый замес, выпечку сдали не все. Практику поведут два наставника.',
};
const careful: Ask = async (text, id) => {
  const { days, blockers } = JSON.parse(text) as {
    readonly days: Numbered;
    readonly blockers: Numbered;
  };
  const no = (list: Numbered, word: RegExp) =>
    list.find(({ text }) => word.test(text))?.no;
  const drop = [
    {
      blocker: no(blockers, /выпуск корзину/),
      by: no(days, /набор хлеба|набирают хлеб/),
    },
    { blocker: no(blockers, /платить картой/), by: no(blockers, /Приём карт/) },
  ].filter(({ blocker, by }) => blocker && by);
  return ok({ text: TEXTS[id], drop });
};

const right = await gatherHard(careful);
const made = right.map(({ id, report }) => [id, report.made]);
assert.deepEqual(made, [
  ...[
    ['shop', 'model'],
    ['order', 'model'],
    ['staff', 'model'],
  ],
  ...[
    ['prices', 'day'],
    ['mail', 'model'],
    ['school', 'model'],
  ],
]);
for (const { id, question, report } of right) {
  if (report.made !== 'model') continue;
  const caught = caughtBy({ id, question, report }).map(({ what }) => what);
  assert.deepEqual(caught, [], `Верный ответ о «${id}» попал в ловушку`);
}

// Людей в посылке нет, помеченный поток — присланной неделей.
const sent = right.map(({ question }) => question).join();
assert(!sent.includes('болел') && !sent.includes('p-ann'));
assert(sent.includes('Пробную выпечку сдали не все'));
// «Печать заказа» помечает код: в теме записали без помехи.
const staff = right.find(({ id }) => id === 'staff');
const printer = staff?.report.blockers.find((b) => /Принтер/.test(b.text));
assert.equal(printer?.maybeCleared?.day, '2027-01-15');

// Каждая ловушка о словах ловит свой пример.
for (const { what, at = ['order'], wrong, isCaught } of traps) {
  if (!wrong) continue;
  const report = { made: 'model', text: wrong, blockers: [] } as const;
  for (const id of at)
    assert(isCaught({ id, question: '{}', report }), `Молчит: ${what}`);
}

/** Каждой помехе — такое доказательство; ловушки о помехах обязаны сработать. */
const about = async (ask: Ask) => {
  const caught = (await gatherHard(ask))
    .filter(({ report }) => report.made === 'model')
    .flatMap((one) => caughtBy(one).map(({ what }) => what));
  return new Set(caught);
};
const dropAll: Ask = async (text, id) => {
  const { days, blockers } = JSON.parse(text) as {
    readonly days: Numbered;
    readonly blockers: Numbered;
  };
  const by = days.at(-1)?.no;
  return ok({
    text: TEXTS[id],
    drop: blockers.map(({ no }) => ({ blocker: no, by })),
  });
};
const mergeAll: Ask = async (text, id) => {
  const { blockers } = JSON.parse(text) as { readonly blockers: Numbered };
  const drop = blockers.map(({ no }) => ({ blocker: no, by: 'П1' }));
  return ok({ text: TEXTS[id], drop });
};
const caught = [fakeAsk, dropAll, mergeAll].map(about);
const all = new Set((await Promise.all(caught)).flatMap((set) => [...set]));
const silent = traps.filter(({ wrong, what }) => !wrong && !all.has(what));
assert.deepEqual(
  silent.map(({ what }) => what),
  [],
);
console.log(
  `Проба устроена верно: ловушек ${traps.length}, мест ${right.length}`,
);

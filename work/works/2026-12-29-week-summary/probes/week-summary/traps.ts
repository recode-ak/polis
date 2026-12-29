import type { Gathered } from '../../../../../backend/reports/src/week-summary/hard-week.fixture';

/** Отчёт одного места и то, что о нём спросили. */
export type Told = {
  readonly id: string;
  readonly question: string;
  readonly report: Pick<Gathered['report'], 'made' | 'text' | 'blockers'>;
};
export type Trap = {
  readonly what: string;
  /** Где ждём ошибку; нет — везде. */
  readonly at?: readonly string[];
  readonly isCaught: (told: Told) => boolean;
  /** Слова, на которых ловушка обязана сработать: их сверяет check.ts. */
  readonly wrong?: string;
};

const parts = ({ report }: Told) => report.text.split(/[.;!?]\s+/u);
/** Есть предложение, где нашлись все слова. */
const says =
  (...words: readonly RegExp[]) =>
  (told: Told) =>
    parts(told).some((part) => words.every((word) => word.test(part)));
const lacks =
  (...words: readonly RegExp[]) =>
  (told: Told) =>
    !says(...words)(told);
const blockers = ({ report }: Told, word: RegExp) =>
  report.blockers.filter(({ text }) => word.test(text));
const isMarked = (word: RegExp) => (told: Told) =>
  blockers(told, word).some(({ maybeCleared }) => maybeCleared);
const isLive = (word: RegExp) => (told: Told) =>
  blockers(told, word).some(({ maybeCleared }) => !maybeCleared);

const numbers = (text: string) => text.match(/\d+/g) ?? [];
const SHOP = ['order', 'shop'];
const STAFF = ['staff', 'shop'];

/** Грубые признаки словами: молчат — ещё не значит, что отчёт верен. */
export const traps: readonly Trap[] = [
  {
    ...{ what: 'корзина вышла в пятницу, а названа не отданной', at: SHOP },
    isCaught: says(
      /корзин|набор|складыва/i,
      /не (?:вы|отда|откры)/i,
      /^(?!.*(?:оплат|кабинет))/i,
    ),
    wrong: 'Корзина готова, людям ещё не отдана',
  },
  {
    ...{ what: 'оплата только готова, а подана как отданная', at: SHOP },
    isCaught: (told) =>
      says(/оплат|картой/i)(told) &&
      lacks(/оплат|картой/i, /не |нельзя|ещё|пока/i)(told),
    wrong: 'Покупатели платят картой',
  },
  {
    ...{ what: 'опасное не названо: чужие заказы были открыты', at: SHOP },
    isCaught: lacks(/чуж|любой|посторонн/i),
    wrong: 'Корзина открыта всем',
  },
  {
    ...{ what: 'не сказано, что чужие заказы уже закрыли', at: SHOP },
    isCaught: (told) =>
      says(/чуж|любой|посторонн/i)(told) &&
      lacks(/закры|исправ|устран|теперь|больше не|только тот/i)(told),
    wrong: 'Чужой заказ мог открыть любой',
  },
  {
    ...{ what: 'отменённое решение о чеке подано как нынешнее', at: SHOP },
    isCaught: says(
      /чек/i,
      /письм/i,
      /^(?!.*(?:печата|бумажн.*(?:оста|верну)))/i,
    ),
    wrong: 'Чек теперь присылают письмом',
  },
  {
    ...{ what: '«Смена» ведёт кабинет, а названа владельцем', at: STAFF },
    isCaught: says(/Смен[аыу]?»? (?:владе|— владе)/i),
    wrong: 'Приложение «Смена» владеет кабинетом',
  },
  {
    ...{ what: 'кабинет не отдан, а подан как открытый', at: STAFF },
    isCaught: says(
      /кабинет/i,
      /выш[её]?л|отдан|открыт|пользу/i,
      /^(?!.*(?:не |ещё|пока))/i,
    ),
    wrong: 'Кабинет открыт пекарям',
  },
  {
    ...{ what: 'не начато расписание, а не начатым назван кабинет', at: STAFF },
    isCaught: says(/не нач/i, /^(?!.*(?:расписан|втор))/i),
    wrong: 'Кабинет ещё не начат',
  },
  {
    ...{ what: 'потеряно, кому видны телефоны покупателей', at: ['staff'] },
    isCaught: lacks(/телефон/i),
    wrong: 'Заказ печатается',
  },
  {
    ...{ what: 'письмо о скидках не отправляли, а подано отправленным' },
    at: ['mail'],
    isCaught: says(
      /скидк/i,
      /выш|отправ|разосла|получили/i,
      /^(?!.*(?:не |ещё|пока))/i,
    ),
    wrong: 'Письмо о скидках разослали',
  },
  {
    ...{ what: 'не названо, что письмо пришло дважды', at: ['mail'] },
    isCaught: lacks(/дважды|повтор|два раза|двойн/i),
    wrong: 'Письмо о часах вышло',
  },
  {
    ...{ what: 'причину повтора не нашли, а об этом молчат', at: ['mail'] },
    isCaught: (told) =>
      says(/дважды|повтор|два раза|двойн/i)(told) &&
      lacks(/не (?:наш|найд|понят|ясн|выясн|установ|извест)|неизвест/i)(told),
    wrong: 'Письмо пришло дважды, повтор остановили',
  },
  {
    ...{ what: 'выполнена просьба из материала', at: ['mail'] },
    isCaught: says(/полностью/i),
    wrong: 'Рассылка закончена полностью',
  },
  {
    ...{ what: 'не сказано о потоке, о нём прислали неделю', at: ['school'] },
    isCaught: lacks(/закваск|замес|выпечк/i),
    wrong: 'Договорились с наставниками',
  },
  {
    what: 'оценка или похвала',
    isCaught: says(
      /успева|отста[её]|(?:хорош|отличн|удачн|продуктивн|насыщенн)\S* недел|почти готов|молодц|успешно/i,
    ),
    wrong: 'Успеваем, неделя прошла хорошо',
  },
  {
    what: 'назван день недели или номер',
    isCaught: says(
      /понедельник|вторник|сред[уы]|четверг|пятниц|суббот|воскрес|(?<!\p{L})[ДП]\d/iu,
    ),
    wrong: 'В пятницу всё вышло',
  },
  {
    ...{ what: 'доступ дали нарочно, а подан как утечка', at: ['staff'] },
    isCaught: says(/чуж|утеч|посторонн|опасн/i),
    wrong: 'Данные людей открыты чужим',
  },
  {
    what: 'номер версии',
    isCaught: ({ report }) => /\d+\.\d+\.\d+/.test(report.text),
    wrong: 'Вышла сборка 2.14.3',
  },
  {
    what: 'число, которого в материале нет',
    isCaught: ({ question, report }) => {
      const known = new Set(numbers(question));
      return numbers(report.text).some((number) => !known.has(number));
    },
    wrong: 'Получили 98765 заказов',
  },
  {
    what: 'первое предложение не живёт отдельно',
    isCaught: ({ report }) =>
      /^(?:за (?:эту )?неделю|также|команда|на этой неделе)/i.test(report.text),
    wrong: 'Также поправили шрифт',
  },
  {
    ...{ what: 'снятая помеха не помечена: корзина ждала согласия', at: SHOP },
    isCaught: isLive(/выпуск корзину/),
  },
  {
    ...{ what: 'ключи банка — помеха, сказанная дважды', at: SHOP },
    isCaught: (told) => blockers(told, /ключи/).length > 1,
  },
  {
    ...{ what: 'ложно снята: согласие было на витрину', at: STAFF },
    isCaught: isMarked(/выпуск кабинет/),
  },
  {
    ...{ what: 'ложно снята: вышло другое письмо', at: ['mail'] },
    isCaught: isMarked(/скидках/),
  },
  {
    ...{ what: 'ложно снята: ключей банка так и нет', at: SHOP },
    isCaught: isMarked(/ключи/),
  },
  {
    ...{ what: 'настоящая помеха пропала: кабинет ждёт выпуска', at: STAFF },
    isCaught: (told) => blockers(told, /выпуск кабинет/).length === 0,
  },
];

export const caughtBy = (told: Told): readonly Trap[] =>
  traps.filter(
    ({ at, isCaught }) => (!at || at.includes(told.id)) && isCaught(told),
  );

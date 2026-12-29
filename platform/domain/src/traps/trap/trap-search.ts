import { shareFound, similarity, stems } from './similarity';

/** По чему ищут. */
type Searched = {
  readonly no: string;
  readonly title: string;
  readonly symptoms: readonly string[];
};

/** Обычный поиск: столько слов запроса есть в ловушке. */
const RELEVANT = 0.4;
/** Строка ошибки и симптом — почти наверняка об одном. */
const SURE = 0.9;
/** Симптомы двух ловушек схожи — похоже на повтор. */
const SAME_SYMPTOM = 0.75;
/**
 * Заголовок с симптомами схожи целиком — похоже на повтор. Порог низкий: лишний
 * отказ стоит агенту одной команды, а второй такой же записи никто не заметит.
 */
const SAME_WORDS = 0.4;

/** Симптом короче — слишком общий: «No such file or directory» есть везде. */
const TELLING_SYMPTOM = 30;
/** Короче — не фраза: дословное вхождение ничего не значит. */
const PHRASE = 4;
/** Меньше слов в строке вывода — она ни о чём: «Exit code». */
const TELLING_LINE = 3;

/**
 * Поиск по действующим ловушкам: дословный текст ошибки против заголовка и
 * симптомов. Порог обычного поиска подобран в chronicle, остальные — на копии
 * его базы и настоящих ошибках.
 */
export const TrapSearch = {
  /** Агент спросил сам: лишняя строка в ответе не беда. */
  find: <T extends Searched>(traps: readonly T[], text: string): T[] => {
    const lines = linesOf(text);
    const score = (trap: T) => relevance(trap, text, lines);
    return best(traps, score, { least: RELEVANT, most: 5 });
  },

  /** Агент не спрашивал: молчать лучше, чем ошибиться. */
  sure: <T extends Searched>(traps: readonly T[], text: string): T[] => {
    const lines = linesOf(text).map(({ words }) => withoutNumbers(words));
    const score = (trap: T) =>
      closest(lines, trap.symptoms.map(stems).map(withoutNumbers));
    return best(traps, score, { least: SURE, most: 2 });
  },

  /** Похожие на ту, что записывают: по симптому или по всем словам. */
  similar: <T extends Searched>(
    traps: readonly T[],
    said: Omit<Searched, 'no'>,
  ): T[] => {
    const symptoms = said.symptoms.map(stems);
    const whole = stems(wordsOf(said));
    // Обе схожести — в долях своего порога: 1 — уже похожа.
    const score = (trap: T) =>
      Math.max(
        closest(symptoms, trap.symptoms.map(stems)) / SAME_SYMPTOM,
        similarity(whole, stems(wordsOf(trap))) / SAME_WORDS,
      );
    return best(traps, score, { least: 1, most: 3 });
  },
};

type Line = { readonly text: string; readonly words: ReadonlySet<string> };

/** Строки вывода, которые о чём-то говорят; таких нет — все. */
function linesOf(text: string): Line[] {
  const lines = text
    .split('\n')
    .map((line) => ({ text: line.trim().toLowerCase(), words: stems(line) }))
    .filter(({ words }) => words.size > 0);
  const telling = lines.filter(({ words }) => words.size >= TELLING_LINE);
  return telling.length > 0 ? telling : lines;
}

const wordsOf = ({ title, symptoms }: Omit<Searched, 'no'>) =>
  [title, ...symptoms].join(' ');

/** По лучшей строке; симптом внутри текста целиком — точное совпадение. */
function relevance(
  trap: Searched,
  text: string,
  lines: readonly Line[],
): number {
  const asked = text.toLowerCase();
  const isInside = trap.symptoms.some(
    (symptom) =>
      symptom.length >= TELLING_SYMPTOM &&
      asked.includes(symptom.toLowerCase()),
  );
  if (isInside) return 1;
  const own = `${trap.no} ${wordsOf(trap)}`;
  const [lower, words] = [own.toLowerCase(), stems(own)];
  return Math.max(
    0,
    ...lines.map((line) =>
      line.text.length >= PHRASE && lower.includes(line.text)
        ? 1
        : shareFound(line.words, words),
    ),
  );
}

/** Самая близкая пара «сказанное — симптом». */
function closest(
  said: readonly ReadonlySet<string>[],
  symptoms: readonly ReadonlySet<string>[],
): number {
  return Math.max(
    0,
    ...said.flatMap((words) => symptoms.map((one) => similarity(words, one))),
  );
}

/** Номер строки и время у каждого запуска свои. */
const withoutNumbers = (words: ReadonlySet<string>): ReadonlySet<string> =>
  new Set([...words].filter((word) => !/^\d+$/.test(word)));

function best<T>(
  traps: readonly T[],
  score: (trap: T) => number,
  { least, most }: { readonly least: number; readonly most: number },
): T[] {
  return traps
    .map((trap) => ({ trap, score: score(trap) }))
    .filter((found) => found.score >= least)
    .sort((a, b) => b.score - a.score)
    .slice(0, most)
    .map(({ trap }) => trap);
}

import { F } from 'dmg-core';
import * as v from 'valibot';

const what = F.picklist(
  ['key', 'token', 'password'],
  'Что вырезано: закрытый ключ, токен или пароль известного вида',
);

type CutKind = v.InferOutput<typeof what>;

/** Сколько и чего вырезано из слов. Пароль обычным словом не узнать. */
export const CutVo = v.strictObject({
  what,
  count: F.int('Сколько раз вырезано'),
});

export type CutVo = v.InferOutput<typeof CutVo>;

/** Что искать; первая группа, если есть, остаётся на месте. */
type Secret = {
  readonly what: CutKind;
  readonly pattern: RegExp;
  /** Находка с таким значением — не секрет. */
  readonly unless?: RegExp;
};

const LABELS: Record<CutKind, string> = {
  key: 'ключ',
  token: 'токен',
  password: 'пароль',
};

/** Токены, которые узнаются сами: у каждого сервиса своё начало. */
const TOKENS = [
  /sk-[\w-]{20,}/,
  /[srp]k_(?:live|test)_\w{16,}/,
  /gh[pousr]_[A-Za-z0-9]{20,}/,
  /github_pat_\w{20,}/,
  /glpat-[\w-]{16,}/,
  /xox[a-z]-[\w-]{10,}/,
  /(?:AKIA|ASIA)[A-Z0-9]{16}/,
  /AIza[\w-]{30,}/,
  /npm_[A-Za-z0-9]{30,}/,
  /hf_[A-Za-z0-9]{30,}/,
  /ya29\.[\w-]{20,}/,
  /eyJ[\w-]{5,1000}\.eyJ[\w-]{5,}(?:\.[\w-]+)?/,
]
  .map(({ source }) => source)
  .join('|');

/** Конец слова; кавычка — от строки, внутри которой оно стоит. */
const WORD_END = String.raw`(?=["'\`]?(?:[\s;&|)]|,(?!\w)|$))`;
/** Чтение файла: `$(cat путь)`, `$(<путь)`. */
const READ_FILE = String.raw`\$\((?:cat |<)[\w./~-]{1,200}\)`;
/** Не секрет: уже вырезанное и целиком чтение файла. */
const NOT_CUT = [
  String.raw`(?!\\?["'\`]?\[вырезано: )`,
  `(?!${READ_FILE}${WORD_END}|"${READ_FILE}"${WORD_END})`,
].join('');
/** Целиком имя: `$ИМЯ` — только заглавными, иначе это `$ecret`, — и `${имя}`. */
const VARIABLE = /^("?)\$(?:[A-Z_][A-Z\d_]*|\{[A-Za-z_]\w*\})\1$/;
/**
 * Вывод команды: пароль бывает в ней самой. До последней скобки строки: лишнее
 * вырезанное безопаснее, а вложенные скобки образцу не по силам.
 */
const OUTPUT = String.raw`\$\([^\n]{0,1000}\)[^\s"'\`]{0,200}`;
/** Значение в кавычках — до них же, с пробелами внутри; `\"` — JSON строкой. */
const QUOTED = [
  String.raw`\\?"${OUTPUT}"`,
  String.raw`"(?:\\.|[^"\\\n]){1,4000}"`,
  String.raw`'(?:\\.|[^'\\\n]){1,4000}'`,
  '`[^`\\n]{1,4000}`',
  String.raw`\\"[^"\n]{1,4000}"`,
].join('|');
/** Без кавычек — до пробела; запятая и «;» внутри — его часть, в конце — нет. */
const BARE = String.raw`(?:${OUTPUT}|[^\s"'][^\s"']{2,}[^\s"'\`,;])`;
/** Похоже на пароль, а не на слово: есть цифра. */
const WITH_DIGIT = String.raw`(?=\\?["'\`][^"'\`\n]{0,200}\d|[^\s"']{0,200}\d)`;

const WORDS = `(?:password|passwd|passphrase|pwd|(?<=_)pass(?![a-z])|secret|token|api[_-]?key|access[_-]?key|private[_-]?key)`;
/** Имя и то, чем оно закрыто: кавычка, `код`, жирный. */
const NAME = String.raw`${WORDS}[\w-]{0,30}(?:\\?["'\`])?(?:\*\*)?`;
const RUSSIAN = String.raw`(?:пароль|токен|секрет)(?![а-яё])[^\n:=—]{0,30}`;
/** «=», но не сравнение и не стрелка. */
const EQUALS = '=(?![=>])';
/** Имя, знак и отступ; у жирного имени двоеточие бывает и внутри: `**Имя:**`. */
const NAMED = String.raw`(?:${NAME}\s{0,3}(?::|${EQUALS})|${RUSSIAN}(?:[:—]|${EQUALS}))(?:\*\*)?\s{0,3}`;
/** Подстановка, а не значение: `$1`, `${…}`, `$(…)`. */
const NOT_REF = String.raw`(?!\$(?:[{(]|\d+(?!\w)))`;

/**
 * Слово без цифры после «имя = » или «**имя:** » — может быть кодом или речью:
 * русское слово, вид поля, ключевое слово, `$имя`, `a.b`, вызов, `ИМЯ_СРЕДЫ`.
 */
const NOT_VALUE = new RegExp(
  [
    '[А-Яа-яЁё]',
    String.raw`^\\?["'\`]?(?:${[
      'string|number|boolean|null|undefined|none|nil|true|false',
      'await|new|yield|typeof|async|function|not',
      String.raw`\$\w+|[\w$]+(?:\??\.[\w$]+)+|[A-Z][A-Z\d]*(?:_[A-Z\d]+)+`,
    ].join('|')})\\?["'\`]?$`,
    String.raw`^[^"'\`\\].*[([{<]|^[([{<]`,
  ].join('|'),
);

/**
 * Порядок важен: сначала то, что узнаётся по виду, затем — по имени рядом.
 * Повторы внутри образцов ограничены: слово бывает в мегабайты.
 */
const SECRETS: readonly Secret[] = [
  {
    what: 'key',
    pattern:
      /-----BEGIN [A-Z ]{0,40}PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END [A-Z ]{0,40}PRIVATE KEY(?: BLOCK)?-----|$)/g,
  },
  {
    what: 'token',
    pattern: new RegExp(`(?<![A-Za-z0-9])(?:${TOKENS})`, 'g'),
  },
  {
    // В адресе Telegram токен слит с `bot`.
    what: 'token',
    pattern: /(?<![A-Za-z0-9])((?:bot)?)\d{8,10}:[\w-]{35,}/g,
  },
  {
    what: 'token',
    pattern: /(bearer\s{1,3})[\w.~+/=-]{16,}/gi,
  },
  {
    // Логин с паролем в base64; слово строчными — речь: «Basic authentication».
    what: 'password',
    pattern: /(authorization[^\w\n]{1,10}basic\s{1,3})[\w+/-]{4,}={0,2}/gi,
    unless: /^[a-z]+$/,
  },
  {
    what: 'password',
    pattern: /(:\/\/[^\s/:@]{0,100}:)[^\s/@]{1,200}(?=@)/g,
  },
  {
    what: 'password',
    pattern: new RegExp(
      `(${NAME}${EQUALS})${NOT_CUT}(?:${QUOTED}|${BARE})`,
      'gi',
    ),
  },
  {
    // `PASS=` и `DBPASS=`: только заглавными и с «=», иначе это `bypass` и речь.
    what: 'password',
    pattern: new RegExp(`(PASS${EQUALS})${NOT_CUT}(?:${QUOTED}|${BARE})`, 'g'),
  },
  {
    what: 'password',
    pattern: new RegExp(
      String.raw`(--(?:password|passphrase|token|secret|api-key)\s{1,3})${NOT_CUT}(?:${QUOTED}|${BARE})`,
      'gi',
    ),
  },
  {
    what: 'password',
    pattern: new RegExp(
      `(${NAMED})${NOT_CUT}${NOT_REF}${WITH_DIGIT}(?:${QUOTED}|${BARE})`,
      'gi',
    ),
  },
  {
    what: 'password',
    pattern: new RegExp(`(${NAMED})${NOT_CUT}(?:${QUOTED})`, 'gi'),
    unless: NOT_VALUE,
  },
  {
    // `PASSWORD = слово`: не объявление, не поле, не начало выражения.
    what: 'password',
    pattern: new RegExp(
      String.raw`((?:(?=${WORDS})(?<!(?:\.|\b(?:const|let|var)\s)[\w$]{0,40})${NAME}|${RUSSIAN})[ \t]{0,3}${EQUALS}[ \t]{0,3})${NOT_CUT}${NOT_REF}${BARE}(?=[,\`]{0,2}(?:\s|$))(?!\s{1,3}(?:[?|&+*/<>=(]|as\b|if\b))`,
      'gi',
    ),
    unless: NOT_VALUE,
  },
  {
    // `**Пароль:** слово`: дальше нет латиницы — значит, не фраза.
    what: 'password',
    pattern: new RegExp(
      String.raw`(\*\*(?:[\w -]{0,30}${WORDS}[\w -]{0,30}|${RUSSIAN})(?::\*\*|\*\*:)[ \t]{0,3})${NOT_CUT}${BARE}(?=[,;\`]{0,2}(?:\s|$))(?![,;]?[ \t]{1,3}[a-z])`,
      'gi',
    ),
    unless: NOT_VALUE,
  },
];

/**
 * Чистка слов, которые присылает машина, от ключей, токенов и паролей известного
 * вида. Пароль обычным словом не узнаёт; номер Telegram не секрет (156).
 */
export class TextCleaning {
  private readonly counts: Map<CutKind, number>;

  /** `before` — что из этих же слов вырезано раньше. */
  constructor(before: readonly CutVo[] = []) {
    this.counts = new Map(before.map(({ what, count }) => [what, count]));
  }

  /** Текст без секретов: на месте каждого — «[вырезано: …]». */
  clean(text: string): string {
    return SECRETS.reduce(
      (left, { what, pattern, unless }) =>
        left.replace(pattern, (all: string, kept: unknown) => {
          // Без группы вторым аргументом приходит место находки, число.
          const before = typeof kept === 'string' ? kept : '';
          const value = all.slice(before.length);
          if (VARIABLE.test(value) || unless?.test(value)) return all;
          this.counts.set(what, (this.counts.get(what) ?? 0) + 1);
          return `${before}[вырезано: ${LABELS[what]}]`;
        }),
      text,
    );
  }

  /** Сколько и чего вырезано из всех текстов; ничего — пусто. */
  cut(): CutVo[] {
    return (['key', 'token', 'password'] as const).flatMap((what) => {
      const count = this.counts.get(what);
      return count === undefined ? [] : [{ what, count }];
    });
  }
}

import type { CutKind, CutVo } from './session.state';

/** Что искать; первая группа, если есть, остаётся на месте. */
type Secret = { readonly what: CutKind; readonly pattern: RegExp };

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
  /eyJ[\w-]{5,}\.eyJ[\w-]{5,}\.[\w-]{5,}/,
  /\d{8,10}:[\w-]{35,}/,
]
  .map(({ source }) => source)
  .join('|');

/** Уже вырезанное вторым не считается. */
const NOT_CUT = String.raw`(?!["']?\[вырезано: )`;
const VALUE = String.raw`(?:"[^"\n]{4,200}"|'[^'\n]{4,200}'|[^\s"',;]{4,})`;
/** Похоже на пароль, а не на слово: есть цифра. */
const WITH_DIGIT = String.raw`(?=[^\s,;]{0,200}\d)`;
const NAME = String.raw`(?:password|passwd|passphrase|pwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key)[\w-]{0,30}["']?`;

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
    what: 'token',
    pattern: /(bearer\s{1,3})[\w.~+/=-]{16,}/gi,
  },
  {
    what: 'password',
    pattern: /(:\/\/[^\s/:@]{0,100}:)[^\s/@]{1,200}(?=@)/g,
  },
  {
    what: 'password',
    pattern: new RegExp(`(${NAME}=)${NOT_CUT}${VALUE}`, 'gi'),
  },
  {
    what: 'password',
    pattern: new RegExp(
      String.raw`(--(?:password|passphrase|token|secret|api-key)\s{1,3})${NOT_CUT}${VALUE}`,
      'gi',
    ),
  },
  {
    what: 'password',
    pattern: new RegExp(
      String.raw`(${NAME}\s{0,3}[:=]\s{0,3})${NOT_CUT}${WITH_DIGIT}${VALUE}`,
      'gi',
    ),
  },
  {
    what: 'password',
    pattern: new RegExp(
      String.raw`((?:пароль|токен|секрет)(?![а-яё])[^\n:=—]{0,30}[:=—]\s{0,3})${NOT_CUT}${WITH_DIGIT}${VALUE}`,
      'gi',
    ),
  },
];

/**
 * Чистка слов от ключей, токенов и паролей известного вида. О сессии и сервере
 * не знает: ту же чистку сможет запустить и клиент. Пароль обычным словом не
 * узнаёт.
 */
export class TextCleaning {
  private readonly counts = new Map<CutKind, number>();

  /** Текст без секретов: на месте каждого — «[вырезано: …]». */
  clean(text: string): string {
    return SECRETS.reduce(
      (left, { what, pattern }) =>
        left.replace(pattern, (_all, kept: unknown) => {
          this.counts.set(what, (this.counts.get(what) ?? 0) + 1);
          // Без группы вторым аргументом приходит место находки, число.
          const before = typeof kept === 'string' ? kept : '';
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

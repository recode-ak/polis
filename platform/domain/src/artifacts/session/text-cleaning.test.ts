import { describe, expect, it } from 'bun:test';
import { TextCleaning } from './text-cleaning';

// Все ключи выдуманы. Собраны из частей, чтобы их не принял за настоящие
// проверяющий репозиторий.

const long = (n: number) => 'aB3dE5gH7j'.repeat(10).slice(0, n);
const KEY = [
  '-----BEGIN OPENSSH PRIVATE ',
  'KEY-----\nabc\ndef\n-----END OPENSSH PRIVATE ',
  'KEY-----',
].join('');

const clean = (text: string) => {
  const cleaning = new TextCleaning();
  return { text: cleaning.clean(text), cut: cleaning.cut() };
};

describe('TextCleaning', () => {
  it.each([
    ['sk-', long(32)],
    ['sk-ant-api03-', `${long(20)}-${long(20)}_AA`],
    ['sk_live_', long(24)],
    ['ghp_', long(36)],
    ['github_pat_', `${long(22)}_${long(40)}`],
    ['glpat-', long(20)],
    ['xoxb-', `123456789012-${long(24)}`],
    ['AKIA', 'ABCDEFGH12345678'],
    ['AIza', long(35)],
    ['npm_', long(36)],
    ['hf_', long(34)],
    ['ya29.', long(40)],
    ['123456789:', long(35)],
    ['eyJhbGciOi.eyJzdWIi', `OiIx.${long(30)}`],
  ])('токен %s… — вырезан, слова вокруг целы', (head, tail) => {
    expect(clean(`вот ${head}${tail}, проверь`)).toEqual({
      text: 'вот [вырезано: токен], проверь',
      cut: [{ what: 'token', count: 1 }],
    });
  });

  it('токен в заголовке — вырезан, имя заголовка остаётся', () => {
    const { text, cut } = clean(`Authorization: Bearer ${long(20)}`);
    expect(text).toBe('Authorization: Bearer [вырезано: токен]');
    expect(cut).toEqual([{ what: 'token', count: 1 }]);
  });

  it('закрытый ключ — целиком; оборванный — до конца текста', () => {
    expect(clean(`до ${KEY} после`)).toEqual({
      text: 'до [вырезано: ключ] после',
      cut: [{ what: 'key', count: 1 }],
    });
    expect(clean(`до ${KEY.slice(0, 50)}`).text).toBe('до [вырезано: ключ]');
  });

  it.each([
    ['DB_PASSWORD=hunter', 'DB_PASSWORD=[вырезано: пароль]'],
    ["export API_KEY='two words'", 'export API_KEY=[вырезано: пароль]'],
    ['"secret": "x9y8z7"', '"secret": [вырезано: пароль]'],
    [
      'CLIENT_SECRET_PROD = "x9y8z7"',
      'CLIENT_SECRET_PROD = [вырезано: пароль]',
    ],
    ['psql --password hunter -h x', 'psql --password [вырезано: пароль] -h x'],
    ['Пароль от базы: qwe123rty', 'Пароль от базы: [вырезано: пароль]'],
    ['пароль — qwe123rty', 'пароль — [вырезано: пароль]'],
    [
      'postgres://app:hunter@db.test/x',
      'postgres://app:[вырезано: пароль]@db.test/x',
    ],
  ])('пароль: %s', (said, left) => {
    expect(clean(said)).toEqual({
      text: left,
      cut: [{ what: 'password', count: 1 }],
    });
  });

  it('разговор о паролях и токенах — не пароль', () => {
    for (const text of [
      'поле password: string, поле token: строка',
      'Пароль: придумай сам',
      'токенов за час: 1200000, секреты — 16мест',
      'пароль меняем там, где он действует',
      'https://host.test:8080/a@b',
      'task-manager-with-a-very-long-name-inside',
    ]) {
      expect(clean(text)).toEqual({ text, cut: [] });
    }
  });

  it('счёт — по видам и по всем текстам; токен под именем — один раз', () => {
    const cleaning = new TextCleaning();
    cleaning.clean(`TOKEN=ghp_${long(36)} и ${KEY}`);
    cleaning.clean(
      `ещё sk-${long(32)}, npm_${long(36)} и PASSWORD=hunter PWD=hunter`,
    );
    expect(cleaning.cut()).toEqual([
      { what: 'key', count: 1 },
      { what: 'token', count: 3 },
      { what: 'password', count: 2 },
    ]);
  });

  it('очищенное чистится в себя же', () => {
    const once = clean(
      `TOKEN="ghp_${long(36)}", PASSWORD=hunter, x://a:b@c, ${KEY}`,
    ).text;
    expect(clean(once)).toEqual({ text: once, cut: [] });
  });

  it('длинное слово без секретов не задерживает', () => {
    const text = 'secret_'.repeat(100_000) + 'a'.repeat(1_000_000);
    const started = performance.now();
    expect(clean(text).text).toBe(text);
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});

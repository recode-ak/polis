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

/** Виды токенов: начало и остальное. */
const TOKENS: readonly (readonly [string, string])[] = [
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
];

const token = 'токен';
const password = 'пароль';
/** Обёртки токена: он узнаётся сам, имени рядом не нужно. */
const TOKEN_IN = [
  ['голым', 'вот @, проверь', token],
  ['в пути адреса', 'https://api.test/@/getMe', token],
  ['в параметре адреса', 'https://api.test/x?key=@&n=1', token],
  ['логином в адресе', 'https://@@git.test/a.git', token],
  ['жирным', '**@**', token],
  ['кодом', 'вот `@`.', token],
  ['жирным именем', '**Ключ:** @', token],
  ['в .env', 'export MY_KEY=@', token],
  ['в JSON', '{"key":"@","n":1}', token],
  ['в JSON строкой', String.raw`{\"key\":\"@\"}`, token],
  ['в заголовке', 'Authorization: token @', token],
  ['в кавычках', "вот '@' и «@»", token],
] as const;

/** Обёртки пароля: его выдаёт имя или место. `@` — сам пароль. */
const PASSWORD_IN = [
  ['.env', 'DB_PASSWORD=@', 'DB_PASSWORD=#'],
  ['.env, pass', 'export SMTP_PASS=@', 'export SMTP_PASS=#'],
  ['.env, одно PASS', 'PASS=@ ./run', 'PASS=# ./run'],
  ['.env, PASS слитно', 'export DBPASS=@', 'export DBPASS=#'],
  ['.env, кавычки', 'API_KEY="@"\nPORT=1', 'API_KEY=#\nPORT=1'],
  ['.env, пробелы', 'PASSWORD = @\nPORT = 1', 'PASSWORD = #\nPORT = 1'],
  ['.env, пробел слева', 'PASSWORD =@', 'PASSWORD =#'],
  ['.env, пробел справа', 'PASSWORD= @', 'PASSWORD= #'],
  ['.env, всё сразу', 'DB_PASS_PROD = "@"', 'DB_PASS_PROD = #'],
  ['код, кавычки', "const token = '@';", 'const token = #;'],
  ['JSON', '{"secret":"@","n":1}', '{"secret":#,"n":1}'],
  ['JSON, пробел', '"secret": "@"', '"secret": #'],
  [
    'JSON строкой',
    String.raw`{\"secret\":\"@\",\"n\":1}`,
    String.raw`{\"secret\":#,\"n\":1}`,
  ],
  ['жирное имя', '- **Пароль:** @\nдальше', '- **Пароль:** #\nдальше'],
  ['жирное имя, латиницей', '**Token:** @', '**Token:** #'],
  ['жирное имя, двоеточие вне', '**Пароль**: @', '**Пароль**: #'],
  ['жирное имя, то же латиницей', '**Token**: @', '**Token**: #'],
  ['жирное имя, значение кодом', '**Пароль:** `@`.', '**Пароль:** #.'],
  [
    'жирное имя, дальше слова',
    '**Пароль:** @, это к базе',
    '**Пароль:** #, это к базе',
  ],
  ['имя кодом', '`PASSWORD` = `@`', '`PASSWORD` = #'],
  ['строка кодом', 'добавь `PASSWORD=@` туда', 'добавь `PASSWORD=#` туда'],
  ['ключ команды', 'psql --password @ -h x', 'psql --password # -h x'],
  ['параметр адреса', 'https://h.test/?token=@', 'https://h.test/?token=#'],
  ['адрес', 'postgres://app:@@db.test/x', 'postgres://app:#@db.test/x'],
] as const;

const seeded = (sample: string, secret: string) =>
  sample
    .replaceAll('@@', `${secret}\0`)
    .replaceAll('@', secret)
    .replaceAll('\0', '@');

describe('TextCleaning', () => {
  describe.each(TOKEN_IN)('токен %s', (_where, sample, label) => {
    it.each(TOKENS)('%s… — вырезан, слова вокруг целы', (head, tail) => {
      const said = seeded(sample, `${head}${tail}`);
      expect(clean(said).text).toBe(seeded(sample, `[вырезано: ${label}]`));
    });
  });

  it('токен бота в адресе Telegram — вырезан, адрес остаётся', () => {
    const bot = `1234567890:${long(35)}`;
    expect(clean(`curl https://api.telegram.org/bot${bot}/getMe`)).toEqual({
      text: 'curl https://api.telegram.org/bot[вырезано: токен]/getMe',
      cut: [{ what: 'token', count: 1 }],
    });
    expect(clean(`bot${bot}`).text).toBe('bot[вырезано: токен]');
    // Длинный номер внутри чужого слова — не токен.
    const id = `robot${bot}`;
    expect(clean(id).text).toBe(id);
  });

  it('токен в заголовке — вырезан, имя заголовка остаётся', () => {
    for (const [header, left] of [
      ['Authorization: Bearer @', 'Authorization: Bearer #'],
      ['"Authorization": "Bearer @"', '"Authorization": "Bearer #"'],
      ["-H 'authorization: bearer @'", "-H 'authorization: bearer #'"],
    ] as const) {
      expect(clean(header.replace('@', long(20)))).toEqual({
        text: left.replace('#', '[вырезано: токен]'),
        cut: [{ what: 'token', count: 1 }],
      });
    }
  });

  it.each([
    ['голым', '@'],
    ['жирным', '**@**'],
    ['блоком кода', '```\n@\n```'],
    ['в .env', 'export X="@"'],
    ['в JSON', '{"k":"@"}'],
  ])('закрытый ключ %s — целиком', (_where, sample) => {
    expect(clean(sample.replace('@', KEY))).toEqual({
      text: sample.replace('@', '[вырезано: ключ]'),
      cut: [{ what: 'key', count: 1 }],
    });
  });

  it.each([
    'Authorization: Basic @',
    '**Authorization:** Basic @',
    "curl -H 'authorization: basic @' https://api.test",
    '{"Authorization":"Basic @","n":1}',
    String.raw`{\"Authorization\": \"Basic @\"}`,
    "headers['Authorization'] = 'Basic @';",
  ])('логин с паролем в заголовке: %s', (header) => {
    // Выдуманные «vera:hunter» и «a:b»: со знаком «=» в конце и без цифр.
    for (const pair of ['vera:hunter', 'a:b', 'vera:x9y8z']) {
      expect(clean(header.replace('@', btoa(pair)))).toEqual({
        text: header.replace('@', '[вырезано: пароль]'),
        cut: [{ what: 'password', count: 1 }],
      });
    }
  });

  it('закрытый ключ — целиком; оборванный — до конца текста', () => {
    expect(clean(`до ${KEY} после`)).toEqual({
      text: 'до [вырезано: ключ] после',
      cut: [{ what: 'key', count: 1 }],
    });
    expect(clean(`до ${KEY.slice(0, 50)}`).text).toBe('до [вырезано: ключ]');
  });

  describe.each(PASSWORD_IN)('пароль: %s', (_where, sample, left) => {
    it.each(['hunter', 'x9y8z7', 'ab,cd;ef'])('%s — вырезан', (secret) => {
      expect(clean(seeded(sample, secret))).toEqual({
        text: left.replace('#', `[вырезано: ${password}]`),
        cut: [{ what: 'password', count: 1 }],
      });
    });
  });

  it.each([
    ["export API_KEY='two words'", 'export API_KEY=#'],
    ['DB_PASSWORD = "correct horse"', 'DB_PASSWORD = #'],
    ['"password": "correct horse"', '"password": #'],
    ['PASSWORD="x"', 'PASSWORD=#'],
    [String.raw`PASSWORD="ab\"cd ef" X=1`, 'PASSWORD=# X=1'],
    [`PASSWORD="${'a b '.repeat(900)}"`, 'PASSWORD=#'],
    [String.raw`PASSWORD='ab\'cd ef' X=1`, 'PASSWORD=# X=1'],
    ['"password": "верный конь 1"', '"password": #'],
    ['**PASSWORD** = hunter', '**PASSWORD** = #'],
    ['PASSWORD=ab,cdef', 'PASSWORD=#'],
    ['PASSWORD=;bcdef; дальше', 'PASSWORD=#; дальше'],
    ['PASSWORD = hunter, проверь', 'PASSWORD = #, проверь'],
    ['DB_PASS: x9y8z7', 'DB_PASS: #'],
    ['PASSWORD=$ecret', 'PASSWORD=#'],
    ['PASSWORD=`hunter', 'PASSWORD=#'],
    ['**Token:** `x9y8z7', '**Token:** #'],
    ['password = $1cret', 'password = #'],
    ['Пароль от базы: qwe123rty', 'Пароль от базы: #'],
    ['пароль — qwe123rty', 'пароль — #'],
    ['пароль = hunter', 'пароль = #'],
  ])('пароль: %s', (said, left) => {
    expect(clean(said)).toEqual({
      text: left.replace('#', '[вырезано: пароль]'),
      cut: [{ what: 'password', count: 1 }],
    });
  });

  it.each([
    'поле password: string, поле token: строка',
    'Пароль: придумай сам',
    'Authorization: Basic authentication, как в Basic Internationalization2',
    'Authorization: Basic <base64>',
    'пароль рядом с именем: `ИМЯ=…`',
    '**Пароль:** придумай сам',
    '**Token:** expires soon',
    '**token:** string',
    'Токен: `HERALD_TOKEN`, секрет — `config.secret`',
    'токенов за час: 1200000, секреты — 16мест',
    'пароль меняем там, где он действует',
    'https://host.test:8080/a@b',
    'task-manager-with-a-very-long-name-inside',
    'compass = north, compass: north1',
    'pass: 12345 и bypass=12345',
    'tests_passed = 12345',
    // PASS в начале имени — только заглавными и с «=».
    'bypass=1, bypass=hunter, pass=hunter',
    'compass = north',
    'pass: true, PASS: hunter',
    '1314 pass, 0 fail',
    'PASS src/x.test.ts',
    'if (PASS==hunter)',
  ])('разговор — не пароль: %s', (text) => {
    expect(clean(text)).toEqual({ text, cut: [] });
  });

  it.each([
    '{ password: string; token?: string }',
    '{"password": "string"}',
    'const token = getToken()',
    'const token = getToken(user, 12)',
    'token = await login(user)',
    'token = new Token()',
    'const token = value',
    'token = value;',
    'this.password = password',
    'token = session.token',
    'token = process.env.TOKEN',
    'token = a ?? b',
    'token = other || none',
    'token = null',
    'if (password == null)',
    'if (password==null) return',
    'if (password === "hunter1")',
    'token => token.id',
    'token=>token.id',
    'WHERE password = $1',
    'WHERE password = $12, name = $2',
    ['password = $', '{PASSWORD}'].join(''),
    'password = $PASSWORD',
    'password = $(cat /run/x1)',
    'secret = [first, second]',
    'WHERE password = $1::text',
    ['password = $', '{DB1_PASS}'].join(''),
    'password = $(secret1)',
  ])('код — не пароль: %s', (text) => {
    expect(clean(text)).toEqual({ text, cut: [] });
  });

  it.each([
    'TOKEN=$(cat /run/x1)',
    'TOKEN=$(cat /run/x)',
    'TOKEN=$HERALD_TOKEN2',
    'TOKEN="$(cat /run/x1)"; curl x',
    'TOKEN="$(<~/.config/x1)"',
    '{"command":"TOKEN=$(cat x1)","n":1}',
    '(TOKEN=$(cat x1) ./run)',
    'DBPASS=$(cat /run/x1)',
    'psql --password $(cat /run/x1) -h x',
    'psql --password "$DB_PASS" -h x',
    'TOKEN=$HERALD_TOKEN2 ./run',
    ['TOKEN=$', '{HERALD_TOKEN2}'].join(''),
    ['"token": "$', '{HERALD_TOKEN2}"'].join(''),
  ])('переменная или чтение файла — не пароль: %s', (text) => {
    expect(clean(text)).toEqual({ text, cut: [] });
  });

  it.each([
    [['PASSWORD=$', '{DB_PASS:-hunter1}'].join(''), 'PASSWORD=#'],
    [['PASSWORD="$', '{DB_PASS:-hunter1}"'].join(''), 'PASSWORD=#'],
    ['PASSWORD=$(pass)hunter1', 'PASSWORD=#'],
    ['PASSWORD="$(cat x)hunter1"', 'PASSWORD=#'],
    ['PASSWORD=$DB_PASS-hunter1', 'PASSWORD=#'],
    ['PASSWORD=hunter$DB_PASS', 'PASSWORD=#'],
    ["PASSWORD='$DB_PASS'", 'PASSWORD=#'],
    ['PASSWORD=$(cat x),hunter1', 'PASSWORD=#'],
    ['PASSWORD=$(pass),hunter1', 'PASSWORD=#'],
  ])('рядом с подстановкой своё слово — пароль: %s', (said, left) => {
    expect(clean(said).text).toBe(left.replace('#', '[вырезано: пароль]'));
  });

  it.each([
    ['TOKEN=$(echo hunter1)', 'TOKEN=#'],
    ['TOKEN="$(echo hunter1)"', 'TOKEN=#'],
    ['TOKEN=$(curl -s -u admin:hunter1 https://x/t) ./run', 'TOKEN=# ./run'],
    ['TOKEN="$(curl -s -u admin:hunter1 https://x/t)"', 'TOKEN=#'],
    ['TOKEN="$(curl -H "A: b" -u a:hunter1 https://x)" y', 'TOKEN=# y'],
    [String.raw`TOKEN=\"$(curl -H \"A\" -u a:hunter1 x)\" y`, 'TOKEN=# y'],
    ['DB_PASSWORD="$(sshpass -p hunter1 ssh h cat f)"', 'DB_PASSWORD=#'],
    ['"password": "$(echo hunter1)"', '"password": #'],
    ['TOKEN=$(login --password hunter1 x)', 'TOKEN=#'],
    ['TOKEN=$(cat x; echo hunter1)', 'TOKEN=#'],
    ['TOKEN=$(cat x | f "$(echo hunter1)") ./run', 'TOKEN=# ./run'],
    ['DBPASS=$(echo hunter1)', 'DBPASS=#'],
    ['psql --password $(echo hunter1) -h x', 'psql --password # -h x'],
  ])('в команде бывает пароль — вырезана целиком: %s', (said, left) => {
    expect(clean(said).text).toBe(left.replace('#', '[вырезано: пароль]'));
  });

  it('токен внутри подстановки — вырезан', () => {
    expect(clean(`TOKEN=$(echo ghp_${long(36)})`).text).toBe(
      'TOKEN=[вырезано: пароль]',
    );
  });

  // Движок, упёршись в предел перебора, бросает искать молча.
  it.each([
    `TOKEN=$(python3 -c "print(load(open('a1.json'))['b'])") ./run`,
    'TOKEN=$(cat x1) ./run',
    'TOKEN="$(cat x1)" ./run',
  ])('пароль в конце длинного текста — вырезан: %s', (line) => {
    const text = `${`${line}\n`.repeat(10_000)}PASSWORD=hunter1`;
    const started = performance.now();
    expect(clean(text).text).toEndWith('\nPASSWORD=[вырезано: пароль]');
    expect(performance.now() - started).toBeLessThan(2_000);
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

  it('два мегабайта начал токена eyJ… не задерживают', () => {
    const text = '-eyJaaaaa'.repeat(222_223);
    const started = performance.now();
    expect(clean(text).text).toBe(text);
    expect(performance.now() - started).toBeLessThan(5_000);
  });

  // Каждый кусок — начало какого-то образца, который дальше не сходится.
  it.each([
    'secret_',
    '-eyJaaaaa-eyJaaaaa.eyJ',
    'bot12345678:',
    '-----BEGIN PRIVATE KEY',
    'sk-ghp_AKIA',
    'bearer ',
    'authorization: basic ',
    '://a:',
    '://aaaa',
    'token=',
    'token = ',
    'token="',
    "token = '",
    'token="\\"',
    'token=\\"',
    'token=`',
    'token=$(',
    'token="$(',
    'token=$(a (b) ',
    'token=,;',
    'token: ',
    'token:',
    '**token:** ',
    '--token ',
    'const token ',
    'пароль ',
    'пароль: ',
    'пароль="',
    '_pass',
    'PASS=',
  ])('длинный текст из «%s» не задерживает', (piece) => {
    const text = piece.repeat(Math.ceil(300_000 / piece.length));
    const started = performance.now();
    clean(text);
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  it('длинное слово без секретов цело', () => {
    const text = 'secret_'.repeat(100_000) + 'a'.repeat(1_000_000);
    expect(clean(text).text).toBe(text);
  });
});

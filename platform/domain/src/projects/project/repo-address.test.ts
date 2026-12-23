import { describe, expect, it } from 'bun:test';
import { RepoAddress } from './repo-address';

const parse = (said: string) => RepoAddress.parse(said)?.text;

describe('RepoAddress.parse: один репозиторий, как бы его ни записали', () => {
  it.each([
    ['хост/путь', 'github.com/recode-ak/polis'],
    ['https', 'https://github.com/recode-ak/polis'],
    ['http', 'http://github.com/recode-ak/polis'],
    ['ssh с git@', 'ssh://git@github.com/recode-ak/polis.git'],
    ['ssh без git@', 'ssh://github.com/recode-ak/polis'],
    ['git@ с двоеточием', 'git@github.com:recode-ak/polis.git'],
    ['.git', 'https://github.com/recode-ak/polis.git'],
    ['хвостовой /', 'https://github.com/recode-ak/polis/'],
    ['.git и /', 'https://github.com/recode-ak/polis.git/'],
    ['.git дважды', 'github.com/recode-ak/polis.git.git'],
    ['.GIT', 'github.com/recode-ak/polis.GIT'],
    ['www.', 'https://www.github.com/recode-ak/polis'],
    ['www. дважды', 'www.www.github.com/recode-ak/polis'],
    ['ssh.github.com', 'git@ssh.github.com:recode-ak/polis.git'],
    ['ssh.github.com, порт', 'ssh://git@ssh.github.com:443/recode-ak/polis'],
    ['порт у https', 'https://github.com:443/recode-ak/polis'],
    ['порт без схемы', 'github.com:443/recode-ak/polis'],
    ['регистр', 'HTTPS://WWW.GitHub.com/Recode-AK/Polis'],
    ['регистр схемы с git@', 'SSH://git@github.com/recode-ak/polis'],
  ])('%s', (_, said) => {
    expect(parse(said)).toBe('github.com/recode-ak/polis');
  });
});

describe('RepoAddress.parse: другие хосты', () => {
  it.each([
    ['https://gitlab.com/team/sub/app.git', 'gitlab.com/team/sub/app'],
    ['git@git.example.com:app', 'git.example.com/app'],
    ['https://git.example.com:8443/~vera/a_b.c', 'git.example.com/~vera/a_b.c'],
    ['ssh.gitlab.com/team/app', 'ssh.gitlab.com/team/app'],
    [
      'https://github.com/recode-ak/recode-ak.github.io.git',
      'github.com/recode-ak/recode-ak.github.io',
    ],
  ])(
    '%s — путь любой длины; показанный адрес разбирается в себя',
    (said, text) => {
      expect(parse(said)).toBe(text);
      expect(parse(text)).toBe(text);
    },
  );
});

describe('RepoAddress.parse: отказ', () => {
  it.each([
    ['логин у https', 'https://vera@github.com/recode-ak/polis'],
    ['git@ у https', 'https://git@github.com/recode-ak/polis'],
    ['пароль', 'https://vera:secret@github.com/recode-ak/polis'],
    ['токен', 'https://ghp_abc123@github.com/recode-ak/polis'],
    ['чужой логин у ssh', 'ssh://vera@github.com/recode-ak/polis'],
    ['пароль у ssh', 'ssh://git:secret@github.com/recode-ak/polis'],
    ['чужой логин с двоеточием', 'vera@github.com:recode-ak/polis'],
    ['git@ без двоеточия', 'git@github.com/recode-ak/polis'],
    ['?', 'https://github.com/recode-ak/polis?tab=code'],
    ['#', 'https://github.com/recode-ak/polis#readme'],
    ['хост без точки', 'localhost/recode-ak/polis'],
    ['псевдоним из ~/.ssh/config', 'git@github-work:recode-ak/polis'],
    ['хост без точки после www.', 'www.com/recode-ak/polis'],
    ['точка на конце хоста', 'https://github.com./recode-ak/polis'],
    ['точка в начале хоста', '.github.com/recode-ak/polis'],
    ['две точки в хосте', 'github..com/recode-ak/polis'],
    ['нет пути', 'github.com'],
    ['вместо пути — /', 'https://github.com/'],
    ['вместо пути — .git', 'gitlab.com/.git'],
    ['// в начале пути', 'gitlab.com//team/app'],
    ['// в середине пути', 'gitlab.com/team//app'],
    ['// в конце пути', 'gitlab.com/team/app//'],
    ['/ после двоеточия', 'git@gitlab.com:/team/app'],
    ['. в пути', 'gitlab.com/team/./app'],
    ['.. в пути', 'gitlab.com/team/x/../app'],
    ['%-код', 'gitlab.com/team/%61pp'],
    ['невидимый знак в пути', 'gitlab.com/team/a\u200bpp'],
    ['невидимый знак в хосте', 'git\u200blab.com/team/app'],
    ['кириллица', 'gitlab.com/team/\u0430pp'],
    ['знак Кельвина в пути', 'gitlab.com/team/\u212Ait'],
    ['знак Кельвина в хосте', 'gitlab.\u212Az/team/kit'],
    ['обратная черта', 'gitlab.com\\team\\app'],
    ['у github.com одно имя', 'github.com/recode-ak'],
    ['у github.com три имени', 'github.com/recode-ak/polis/issues'],
    ['git://', 'git://github.com/recode-ak/polis'],
    ['git+ssh://', 'git+ssh://git@github.com/recode-ak/polis'],
    ['две схемы', 'https://https://github.com/recode-ak/polis'],
    ['порт не числом', 'https://gitlab.com:abc/team/app'],
  ])('%s', (_, said) => {
    expect(parse(said)).toBeUndefined();
  });
});

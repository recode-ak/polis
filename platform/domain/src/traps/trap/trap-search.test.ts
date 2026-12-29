import { describe, expect, it } from 'bun:test';
import { TrapSearch } from './trap-search';

const SSH = {
  no: 'K-20261130-ssh1',
  title: 'ssh-деплой: bun не найден',
  symptoms: ['bash: line 1: bun: command not found'],
};
const BIOME = {
  no: 'K-20261130-biom',
  title: 'Biome схлопывает массивы JSON',
  symptoms: ['Formatter would have printed the following content'],
};
const BRACES = {
  no: 'K-20261130-md01',
  title: 'markdown-it экранирует фигурные скобки',
  symptoms: ['{{ value }} выводится текстом'],
};
const ALL = [BIOME, BRACES, SSH];

const nos = (found: readonly { no: string }[]) => found.map(({ no }) => no);

describe('обычный поиск', () => {
  it.each([
    ['дословно', 'bash: line 1: bun: command not found', SSH],
    ['другая оболочка', 'zsh: bun: command not found', SSH],
    ['слова в другой форме', 'массив json biome', BIOME],
    ['номер', 'K-20261130-md01', BRACES],
    [
      'в несколько строк, вокруг ошибки — постороннее',
      '$ ssh prod deploy\nstarting deploy step one two three\nzsh: bun: command not found\n',
      SSH,
    ],
    [
      'симптом внутри строки с путём и числом этого запуска',
      '[2026-12-29 10:00] /srv/app/deploy.sh: bash: line 1: bun: command not found (retry 2)',
      SSH,
    ],
  ])('%s — первая в ответе', (_, text, trap) => {
    expect(nos(TrapSearch.find(ALL, text))[0]).toBe(trap.no);
  });

  it('постороннего не находит', () => {
    expect(TrapSearch.find(ALL, 'telegram: chat was deleted')).toEqual([]);
    expect(TrapSearch.find(ALL, '***')).toEqual([]);
  });

  it('общая строка вывода не заслоняет саму ошибку', () => {
    const noise = Array.from({ length: 6 }, (_, at) => ({
      no: `K-20261201-000${at}`,
      title: `Exit code в отчёте сборки ${at}`,
      symptoms: ['сборка упала'],
    }));
    const text = 'Exit code\nzsh: bun: command not found';
    expect(nos(TrapSearch.find([...noise, SSH], text))[0]).toBe(SSH.no);
  });

  it('лучшая первой, не больше пяти', () => {
    const others = Array.from({ length: 7 }, (_, at) => ({
      no: `K-20261201-000${at}`,
      title: `bun: сборка ${at}`,
      symptoms: ['command failed'],
    }));
    const found = TrapSearch.find([...others, SSH], 'bun command not found');
    expect(found).toHaveLength(5);
    expect(found[0]?.no).toBe(SSH.no);
  });
});

describe('почти наверняка', () => {
  it.each([
    [
      'тот же текст, другой номер строки',
      'bash: line 7: bun: command not found',
    ],
    ['без номера строки', 'bash: bun: command not found'],
    [
      'числа этого запуска',
      '412: bash: line 1: bun: command not found 95 1024',
    ],
  ])('%s — находит', (_, text) => {
    expect(nos(TrapSearch.sure(ALL, text))).toEqual([SSH.no]);
  });

  it.each([
    ['слова есть только в заголовке', 'Biome схлопывает массивы JSON'],
    ['разведка', 'ls: cannot access /srv/bun: No such file or directory'],
    ['нет другой команды', 'bash: line 1: jq: command not found'],
  ])('%s — молчит', (_, text) => {
    expect(TrapSearch.sure(ALL, text)).toEqual([]);
  });

  it('не больше двух', () => {
    const copies = [1, 2, 3].map((at) => ({
      ...SSH,
      no: `K-20261201-000${at}`,
    }));
    const found = TrapSearch.sure(copies, 'bash: bun: command not found');
    expect(found).toHaveLength(2);
  });
});

describe('похожая при записи', () => {
  it('та же ошибка под другим заголовком', () => {
    const said = {
      title: 'Удалённый запуск не видит PATH',
      symptoms: ['нет вывода', 'bash: bun: command not found'],
    };
    expect(nos(TrapSearch.similar(ALL, said))).toEqual([SSH.no]);
  });

  it('то же самое другими словами', () => {
    const said = {
      title: 'Biome схлопывает массив в JSON',
      symptoms: ['Formatter printed other content'],
    };
    expect(nos(TrapSearch.similar(ALL, said))).toEqual([BIOME.no]);
  });

  it('то же, но половина слов своя', () => {
    const known = {
      no: 'K-20261130-move',
      title: 'bun не находит пакет после переезда папки',
      symptoms: ['Cannot find package left-pad from src/main.ts'],
    };
    const said = {
      title: 'После переименования каталога bun не видит пакет',
      symptoms: ['ResolveMessage: Cannot find package'],
    };
    expect(nos(TrapSearch.similar([...ALL, known], said))).toEqual([known.no]);
  });

  it('другая ошибка того же инструмента — не похожа', () => {
    const said = {
      title: 'Biome не видит конфиг во вложенном каталоге',
      symptoms: ['Found a nested root configuration'],
    };
    expect(TrapSearch.similar(ALL, said)).toEqual([]);
  });
});

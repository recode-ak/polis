import { describe, expect, it } from 'bun:test';
import { RunnerEnv } from './runner-env';
import type { EnvVars } from './runner-env.types';

// Разбор переменных окружения раннера в AppEnv (ARC-09: читает только
// точка входа, класс получает их словарём).

const DIR = '/tmp/app';

const parse = (vars: EnvVars) => new RunnerEnv(vars, 'cli').toAppEnv();

describe('RunnerEnv.toAppEnv', () => {
  it('все переменные заданы: люди — из сервиса, имя всегда спрашивают, копия — на случай сбоя', () => {
    const vars = { APP_MODE: 'production', APP_DATA_DIR: DIR };
    expect(parse({ ...vars, USERS_URL: 'http://127.0.0.1:4100' })).toEqual({
      mode: 'production',
      dataDir: DIR,
      users: {
        url: 'http://127.0.0.1:4100',
        app: 'polis',
        copy: '/tmp/app/users-copy-cli.json',
        copyMaxAge: 0,
      },
    });
  });

  it('копия людей у каждого раннера своя: файл — одному процессу', () => {
    const vars = { APP_DATA_DIR: DIR, USERS_URL: 'http://127.0.0.1:4100' };
    expect(new RunnerEnv(vars, 'service').toAppEnv().users).toMatchObject({
      copy: '/tmp/app/users-copy-service.json',
    });
  });

  it('нет USERS_URL (или пустой) — люди из файла каталога данных, без примеров', () => {
    const users = { people: [], file: '/tmp/app/users.json' };
    expect(parse({ APP_DATA_DIR: DIR }).users).toEqual(users);
    expect(parse({ APP_DATA_DIR: DIR, USERS_URL: '' }).users).toEqual(users);
  });

  it('нет USERS_URL (или пустой) в production — исключение конфигурации', () => {
    const vars = { APP_MODE: 'production', APP_DATA_DIR: DIR };
    const reason = 'USERS_URL: в production нужен адрес сервиса людей';
    expect(() => parse(vars)).toThrow(reason);
    expect(() => parse({ ...vars, USERS_URL: '' })).toThrow(reason);
  });

  it('USERS_URL — не адрес http(s) — исключение с тем, что задано', () => {
    for (const url of ['люди', 'localhost:4100', 'ftp://127.0.0.1']) {
      expect(() => parse({ APP_DATA_DIR: DIR, USERS_URL: url })).toThrow(
        `USERS_URL: «${url}» — ожидается адрес http:// или https://`,
      );
    }
    const users = { url: 'https://people.example' };
    expect(
      parse({ APP_DATA_DIR: DIR, USERS_URL: users.url }).users,
    ).toMatchObject(users);
  });

  it('FEED_URL — адрес шины; нет или пустой — вести не уходят', () => {
    const FEED_URL = 'http://127.0.0.1:4520';
    expect(parse({ APP_DATA_DIR: DIR, FEED_URL }).feedUrl).toBe(FEED_URL);
    expect(parse({ APP_DATA_DIR: DIR }).feedUrl).toBeUndefined();
    expect(parse({ APP_DATA_DIR: DIR, FEED_URL: '' }).feedUrl).toBeUndefined();
    for (const url of ['шина', '127.0.0.1:4520', `${FEED_URL}/?a=1`]) {
      expect(() => parse({ APP_DATA_DIR: DIR, FEED_URL: url })).toThrow(
        'FEED_URL: ожидается адрес http:// или https:// без «?» и «#»',
      );
    }
  });

  it('по умолчанию (или пусто) — development', () => {
    expect(parse({ APP_DATA_DIR: DIR }).mode).toBe('development');
    expect(parse({ APP_DATA_DIR: DIR, APP_MODE: '' }).mode).toBe('development');
  });

  it('нет APP_DATA_DIR (или пустой) — исключение конфигурации', () => {
    expect(() => parse({})).toThrow('APP_DATA_DIR: не задан каталог данных');
    expect(() => parse({ APP_DATA_DIR: '' })).toThrow('APP_DATA_DIR');
  });

  it('неизвестный режим — исключение с перечнем допустимых', () => {
    expect(() => parse({ APP_DATA_DIR: DIR, APP_MODE: 'prod' })).toThrow(
      'APP_MODE: «prod» — ожидается test | development | production',
    );
  });

  describe('модель разбора', () => {
    const model = {
      MODEL_URL: 'https://model.example/v1',
      MODEL_NAME: 'm-1',
      MODEL_KEY: 'key-that-nobody-prints',
    };
    const parsed = (vars: EnvVars) =>
      parse({ APP_DATA_DIR: DIR, ...vars }).model;

    it('названа целиком — в окружении приложения; не названа или пусто — нет', () => {
      expect(parsed(model)).toEqual({
        url: 'https://model.example/v1',
        name: 'm-1',
        key: 'key-that-nobody-prints',
      });
      expect(parsed({})).toBeUndefined();
      const empty = { MODEL_URL: '', MODEL_NAME: '', MODEL_KEY: '' };
      expect(parsed(empty)).toBeUndefined();
    });

    it('названа не вся — исключение говорит, чего нет', () => {
      expect(() => parsed({ ...model, MODEL_KEY: '' })).toThrow(
        'MODEL_KEY: не задано, а модель разбора названа',
      );
      expect(() => parsed({ MODEL_KEY: model.MODEL_KEY })).toThrow(
        'MODEL_URL, MODEL_NAME: не задано, а модель разбора названа',
      );
      for (const [name, value] of Object.entries(model)) {
        expect(() => parsed({ [name]: value })).toThrow('не задано');
      }
    });

    it('адрес не http(s) — исключение без самого значения', () => {
      for (const url of [model.MODEL_KEY, 'ftp://model.example']) {
        expect(() => parsed({ ...model, MODEL_URL: url })).toThrow(
          /^MODEL_URL: ожидается адрес http:\/\/ или https:\/\/$/,
        );
      }
    });
  });
});

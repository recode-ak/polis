import { describe, expect, it } from 'bun:test';
import { ServiceEnv } from './service-env';

const DIR = '/tmp/app';
const URL = 'http://127.0.0.1:4100';

describe('ServiceEnv', () => {
  it('режим не задан (или пустой) — production: без сервиса людей не запустится', () => {
    for (const vars of [{}, { APP_MODE: '' }]) {
      const at = { ...vars, APP_DATA_DIR: DIR };
      expect(() => new ServiceEnv(at).toAppEnv()).toThrow('USERS_URL');
      expect(new ServiceEnv({ ...at, USERS_URL: URL }).toAppEnv()).toEqual({
        mode: 'production',
        dataDir: DIR,
        users: {
          url: URL,
          app: 'polis',
          copy: '/tmp/app/users-copy-service.json',
          copyMaxAge: 0,
        },
      });
    }
  });

  it('режим назван — он и есть', () => {
    const vars = { APP_DATA_DIR: DIR, APP_MODE: 'development' };
    expect(new ServiceEnv(vars).toAppEnv().mode).toBe('development');
  });

  it('порт — число до 65535; 0 — любой свободный', () => {
    for (const port of [0, 4530, 65_535]) {
      expect(new ServiceEnv({ APP_PORT: `${port}` }).port()).toBe(port);
    }
  });

  it.each([undefined, '', 'x', '-1', '80.5', ' 80', '65536'])(
    'порт %p — отказ настройки',
    (raw) => {
      expect(() => new ServiceEnv({ APP_PORT: raw }).port()).toThrow(
        `APP_PORT: «${raw ?? ''}» — ожидается номер порта`,
      );
    },
  );
});

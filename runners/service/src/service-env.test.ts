import { describe, expect, it } from 'bun:test';
import type { EnvVars } from '@polis/assembly';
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
        'APP_PORT: ожидается номер порта',
      );
    },
  );

  describe('приём из сети', () => {
    const KEYS = `${'k'.repeat(43)}:5e3d1c2b-7a6f-4e8d-b9c0-a1f2e3d4c5b6`;
    const intake = (vars: EnvVars) => new ServiceEnv(vars).intake();

    it('порт и ключи названы — приём есть; порта нет или пусто — выключен', () => {
      const on = intake({ INTAKE_PORT: '4531', INTAKE_KEYS: KEYS });
      expect([on?.port, on?.keys.size]).toEqual([4531, 1]);
      for (const vars of [{}, { INTAKE_PORT: '' }]) {
        expect(intake(vars)).toBeUndefined();
        expect(intake({ ...vars, INTAKE_KEYS: KEYS })).toBeUndefined();
      }
    });

    it('кому вести дела — своей переменной; нет её — никому', () => {
      const vars = { INTAKE_PORT: '4531', INTAKE_KEYS: KEYS };
      expect(intake(vars)?.keys.leadingSize).toBe(0);
      const INTAKE_DEED_KEYS = 'k'.repeat(43);
      expect(intake({ ...vars, INTAKE_DEED_KEYS })?.keys.leadingSize).toBe(1);
    });

    it('порт негодный или ключей нет — отказ настройки', () => {
      expect(() => intake({ INTAKE_PORT: 'x', INTAKE_KEYS: KEYS })).toThrow(
        'INTAKE_PORT: ожидается номер порта',
      );
      for (const vars of [{}, { INTAKE_KEYS: '' }]) {
        expect(() => intake({ INTAKE_PORT: '4531', ...vars })).toThrow(
          'INTAKE_KEYS: не заданы, а INTAKE_PORT назван',
        );
      }
    });
  });
});

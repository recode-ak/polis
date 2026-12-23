import { join } from 'node:path';
import type { AppEnv } from '@polis/assembly';
import type { AppMode } from 'dmg-core/app';
import type { UsersSource } from 'open-users/connect';
import type { EnvVars } from './runner-env.types';

const MODES: readonly AppMode[] = ['test', 'development', 'production'];

/**
 * Окружение раннера → `AppEnv` (ARC-09: окружение процесса читает только
 * точка входа и передаёт сюда словарём). Переменные: `APP_MODE` (по
 * умолчанию `development`), `APP_DATA_DIR` (обязателен), `USERS_URL` — адрес
 * сервиса людей (обязателен в `production`; нет — люди из файла каталога
 * данных). Негодное значение — исключение (ошибка конфигурации, ERR-01).
 */
export class RunnerEnv {
  constructor(private readonly vars: EnvVars) {}

  toAppEnv(): AppEnv {
    const mode = RunnerEnv.mode(this.vars.APP_MODE);
    const dataDir = RunnerEnv.dataDir(this.vars.APP_DATA_DIR);
    const users = RunnerEnv.users(this.vars.USERS_URL, mode, dataDir);
    return { mode, dataDir, users };
  }

  /** Адрес проверен здесь: иначе упала бы сборка, мимо кода ошибки окружения. */
  private static users(
    url: string | undefined,
    mode: AppMode,
    dataDir: string,
  ): UsersSource {
    if (url === undefined || url === '') {
      if (mode === 'production') {
        throw new Error('USERS_URL: в production нужен адрес сервиса людей');
      }
      return { people: [], file: join(dataDir, 'users.json') };
    }
    const protocol = URL.canParse(url) ? new URL(url).protocol : undefined;
    if (protocol !== 'http:' && protocol !== 'https:') {
      throw new Error(
        `USERS_URL: «${url}» — ожидается адрес http:// или https://`,
      );
    }
    return { url, app: 'polis', copy: join(dataDir, 'users-copy.json') };
  }

  private static dataDir(raw: string | undefined): string {
    if (raw === undefined || raw === '') {
      throw new Error('APP_DATA_DIR: не задан каталог данных');
    }
    return raw;
  }

  private static mode(raw: string | undefined): AppMode {
    if (raw === undefined || raw === '') return 'development';
    const mode = MODES.find((m) => m === raw);
    if (mode === undefined) {
      throw new Error(`APP_MODE: «${raw}» — ожидается ${MODES.join(' | ')}`);
    }
    return mode;
  }
}

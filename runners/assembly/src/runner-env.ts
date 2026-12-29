import { join } from 'node:path';
import type { AppMode } from 'dmg-core/app';
import type { UsersSource } from 'open-users/connect';
import type { AppEnv } from './app.types';
import type { EnvVars } from './runner-env.types';

/** Код выхода процесса при негодном окружении или данных: до работы не дошло. */
export const EXIT_CONFIG = 3;

/** Раннер, чьё это окружение: копия людей — своя у раннера, одна на все команды. */
export type RunnerName = 'cli' | 'service';

/** Модель разбора сессий: все три или ни одной. */
export const MODEL_VARS = ['MODEL_URL', 'MODEL_NAME', 'MODEL_KEY'] as const;

/** Что сказать, когда модели нет. */
export const MODEL_OFF = `Разбор сессий и итог дня выключены: не заданы ${MODEL_VARS.join(', ')}`;

/** Что сказать, когда шины нет. */
export const FEED_OFF = 'События приложениям не уходят: не задан FEED_URL';

const MODES: readonly AppMode[] = ['test', 'development', 'production'];

/**
 * Окружение раннера → `AppEnv` (ARC-09: окружение процесса читает только
 * точка входа и передаёт сюда словарём). Переменные: `APP_MODE` (по
 * умолчанию `development`), `APP_DATA_DIR` (обязателен), `USERS_URL` — адрес
 * сервиса людей (обязателен в `production`; нет — люди из файла каталога
 * данных), `MODEL_URL`, `MODEL_NAME`, `MODEL_KEY` — модель разбора, `FEED_URL` — адрес шины событий
 * (нет — вести приложениям не уходят). Переменные одного раннера он разбирает
 * сам. Негодное значение — исключение (ошибка конфигурации, ERR-01).
 */
export class RunnerEnv {
  constructor(
    private readonly vars: EnvVars,
    private readonly runner: RunnerName,
  ) {}

  toAppEnv(): AppEnv {
    const mode = RunnerEnv.mode(this.vars.APP_MODE);
    const dataDir = RunnerEnv.dataDir(this.vars.APP_DATA_DIR);
    const users = this.users(mode, dataDir);
    const [model, feedUrl] = [this.model(), this.feedUrl()];
    return { mode, dataDir, users, model, feedUrl };
  }

  /**
   * Модель разбора: названа целиком или не названа вовсе. Значений в отказе
   * нет: ключ легко вставить не в ту строку.
   */
  private model(): AppEnv['model'] {
    const { MODEL_URL: url, MODEL_NAME: name, MODEL_KEY: key } = this.vars;
    if (!url && !name && !key) return undefined;
    if (!url || !name || !key) {
      const missing = MODEL_VARS.filter((variable) => !this.vars[variable]);
      throw new Error(
        `${missing.join(', ')}: не задано, а модель разбора названа`,
      );
    }
    if (!RunnerEnv.isHttp(url)) {
      throw new Error('MODEL_URL: ожидается адрес http:// или https://');
    }
    return { url, name, key };
  }

  /** К адресу шины дописывают путь: строка запроса и якорь его испортят. */
  private feedUrl(): string | undefined {
    const { FEED_URL: url } = this.vars;
    if (!url) return undefined;
    if (!RunnerEnv.isHttp(url) || /[?#]/.test(url)) {
      throw new Error(
        'FEED_URL: ожидается адрес http:// или https:// без «?» и «#»',
      );
    }
    return url;
  }

  /** Адрес проверен здесь: иначе упала бы сборка, мимо кода ошибки окружения. */
  private users(mode: AppMode, dataDir: string): UsersSource {
    const url = this.vars.USERS_URL;
    if (url === undefined || url === '') {
      if (mode === 'production') {
        throw new Error('USERS_URL: в production нужен адрес сервиса людей');
      }
      return { people: [], file: join(dataDir, 'users.json') };
    }
    if (!RunnerEnv.isHttp(url)) {
      throw new Error(
        `USERS_URL: «${url}» — ожидается адрес http:// или https://`,
      );
    }
    // Копия — только на случай сбоя: приложения спрашивают имя у того же
    // сервиса, и из копии у компании стояло бы прежнее.
    const copy = join(dataDir, `users-copy-${this.runner}.json`);
    return { url, app: 'polis', copy, copyMaxAge: 0 };
  }

  private static isHttp(url: string): boolean {
    return (
      URL.canParse(url) && ['http:', 'https:'].includes(new URL(url).protocol)
    );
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

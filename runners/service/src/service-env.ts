import { type AppEnv, type EnvVars, RunnerEnv } from '@polis/assembly';

/**
 * Окружение сервиса: то же, что у команды, и `APP_PORT`. Режим не задан —
 * `production`: забытая настройка даёт отказ запуска, а не людей из файла.
 */
export class ServiceEnv {
  constructor(private readonly vars: EnvVars) {}

  toAppEnv(): AppEnv {
    const mode = this.vars.APP_MODE || 'production';
    const vars = { ...this.vars, APP_MODE: mode };
    return new RunnerEnv(vars, 'service').toAppEnv();
  }

  /** 0 — любой свободный: для проб. */
  port(): number {
    const raw = this.vars.APP_PORT ?? '';
    const port = Number(raw);
    if (!/^\d+$/.test(raw) || port > 65_535) {
      throw new Error(`APP_PORT: «${raw}» — ожидается номер порта`);
    }
    return port;
  }
}

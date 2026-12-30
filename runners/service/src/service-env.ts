import { type AppEnv, type EnvVars, RunnerEnv } from '@polis/assembly';
import { IntakeKeys } from './intake-keys';
import type { IntakeSpec } from './intake-server';

/** Что сказать, когда приёма из сети нет. */
export const INTAKE_OFF =
  'Приём сессий по сети не включён: не задан INTAKE_PORT';

/**
 * Окружение сервиса: то же, что у команды, `APP_PORT` и `INTAKE_*`. Режим не задан —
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
    return this.portOf('APP_PORT');
  }

  /** Приём из сети; `INTAKE_PORT` не назван — выключен. */
  intake(): IntakeSpec | undefined {
    const { INTAKE_PORT, INTAKE_KEYS, INTAKE_DEED_KEYS } = this.vars;
    if (!INTAKE_PORT) return undefined;
    const port = this.portOf('INTAKE_PORT');
    if (!INTAKE_KEYS) {
      throw new Error('INTAKE_KEYS: не заданы, а INTAKE_PORT назван');
    }
    return { port, keys: IntakeKeys.parse(INTAKE_KEYS, INTAKE_DEED_KEYS) };
  }

  private portOf(name: string): number {
    const raw = this.vars[name] ?? '';
    const port = Number(raw);
    if (!/^\d+$/.test(raw) || port > 65_535) {
      // Без значения: ключ легко вставить не в ту строку.
      throw new Error(`${name}: ожидается номер порта`);
    }
    return port;
  }
}

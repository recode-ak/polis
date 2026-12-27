import type { OpenAiModelSpec } from '@polis/be-artifacts';
import type { AppUser } from '@polis/kernel';
import type { PersonCaller, Result } from 'dmg-core';
import type {
  AppMode,
  Clock,
  DelegationClaim,
  DelegationDenied,
  EventBus,
  Logger,
  Trace,
} from 'dmg-core/app';
import type { UsersSource, UsersUnavailable } from 'open-users/connect';

/**
 * Окружение приложения (D-50) — простые данные: раннер собирает их из
 * окружения процесса, приложение само окружение не читает (ARC-09).
 */
export type AppEnv = {
  readonly mode: AppMode;
  /** Каталог данных: лог операций — `oplog/`, хранилища модулей — рядом. */
  readonly dataDir: string;
  /** Откуда люди: сервис с копией или список в памяти. */
  readonly users: UsersSource;
  /** Чем разбирать сессии; нет — разбор и запись работы выключены. */
  readonly model?: OpenAiModelSpec;
  /** Адрес шины событий; нет — вести приложениям не копятся и не уходят. */
  readonly feedUrl?: string;
};

/**
 * Подмена портов контекста — для тестов и встраивания. Не задан — боевой:
 * `InProcEventBus`, `ConsoleLogger`, `systemClock`.
 */
export type AppPorts = {
  readonly bus?: EventBus;
  readonly logger?: Logger;
  readonly clock?: Clock;
};

/**
 * Резолвер `Caller` (D-89): идентичность из транспорта → человек на входе;
 * `trace` — для вопроса сервису людей. Сервис молчит и человека нет в копии —
 * `SERVICE_UNAVAILABLE`, а не гость. Заявка `claim`: отказ —
 * `DELEGATION_DENIED` в `Result`, тихого входа «как сам себе» нет.
 */
export type CallerResolver = {
  resolve(
    uuid: string | undefined,
    trace: Trace,
    claim?: DelegationClaim,
  ): Promise<
    Result<PersonCaller<AppUser>, DelegationDenied | UsersUnavailable>
  >;
};

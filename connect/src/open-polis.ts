import type { CompanyExample } from '@polis/be-polis';
import { ExternalPolisModuleDef } from '@polis/domain/polis/contract';
import type { Identified } from 'dmg-core';
import {
  HttpCommandTransport,
  ModuleApi,
  type ModuleDeps,
  type ModuleFactory,
  remoteModule,
} from 'dmg-core/app';
import { CompaniesTransport } from './companies-transport';
import { PausedTransport } from './paused-transport';

/** Живой сервис. */
export type ServiceSource = {
  /** Адрес сервиса на этой же машине. */
  readonly url: string;
  /** Имя приложения — видно в журнале сервиса. */
  readonly app: string;
};

/** Без сервиса: компании в памяти приложения. Не для production. */
export type CompaniesSource = {
  /** Свои примеры, `company({ … })`. */
  readonly companies: readonly CompanyExample[];
  /**
   * Сервис «недоступен»: каждый вызов отвечает `SERVICE_UNAVAILABLE`. Читается
   * при каждом вызове — тест ломает и чинит его посреди сценария.
   */
  down?: boolean;
};

/** Откуда компании: смена источника кода приложения не меняет. */
export type OpenPolisSource = ServiceSource | CompaniesSource;

/** Компания для `companies`: типы подсказывают поля там, где пишется пример. */
export const company = (example: CompanyExample): CompanyExample => example;

/**
 * Сколько ждать ответа, мс. Сервис сам ждёт людей до 3 с и отдаёт компанию без
 * имён: ждать столько же значило бы получить «недоступен» вместо неё.
 */
const PATIENCE = 5000;

/** Модуль «Полис» для сборки приложения: строка в списке модулей `ApiApp`. */
export function polis<U extends Identified>(
  source: OpenPolisSource,
): ModuleFactory<U> {
  return {
    def: ExternalPolisModuleDef,
    create: (deps) => {
      const { logger } = deps.app;
      const transport = transportOf<U>(source, deps);
      return remoteModule<typeof ExternalPolisModuleDef, U>(
        ExternalPolisModuleDef,
        new ModuleApi(ExternalPolisModuleDef, transport, logger),
        deps,
      );
    },
  };
}

function transportOf<U extends Identified>(
  source: OpenPolisSource,
  { app }: ModuleDeps,
) {
  if ('companies' in source) return new CompaniesTransport<U>(source, app);
  const service = new HttpCommandTransport<U>({
    url: source.url,
    app: source.app,
    logger: app.logger,
    timeoutMs: PATIENCE,
  });
  return new PausedTransport<U>(service, app.clock);
}

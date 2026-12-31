import type { CompanyExample } from '@polis/be-polis';
import { ExternalActivitiesModuleDef } from '@polis/domain/activities/contract';
import { ExternalAppsModuleDef } from '@polis/domain/apps/contract';
import { ExternalHistoryModuleDef } from '@polis/domain/history/contract';
import { ExternalLaborModuleDef } from '@polis/domain/labor/contract';
import { ExternalPolisModuleDef } from '@polis/domain/polis/contract';
import { ExternalProjectsModuleDef } from '@polis/domain/projects/contract';
import { ExternalQuestionnairesModuleDef } from '@polis/domain/questionnaires/contract';
import { ExternalReportsModuleDef } from '@polis/domain/reports/contract';
import type { AnyModuleDef, Identified } from 'dmg-core';
import {
  HttpCommandTransport,
  ModuleApi,
  type ModuleDeps,
  type ModuleFactory,
  remoteModule,
} from 'dmg-core/app';
import { CompaniesTransport } from './companies-transport';
import type { ProjectExample } from './examples';
import { PausedTransport } from './paused-transport';

/** Живой сервис. */
export type ServiceSource = {
  /** Адрес сервиса на этой же машине. */
  readonly url: string;
  /**
   * Имя приложения, `name` из `listApps`: по нему polis узнаёт хозяина полиса;
   * видно и в журнале сервиса.
   */
  readonly app: string;
};

export type { ProjectExample };

/** Без сервиса: компании в памяти приложения. Не для production. */
export type CompaniesSource = {
  /** Свои примеры, `company({ … })`. */
  readonly companies: readonly CompanyExample[];
  /** Их проекты с записями работы, `project({ … })`; нет — проектов нет. */
  readonly projects?: readonly ProjectExample[];
  /** Имя приложения, как `app` живого сервиса; нет — полиса с хозяином не изменить. */
  readonly app?: string;
  /**
   * Сервис «недоступен»: каждый вызов отвечает `SERVICE_UNAVAILABLE`. Читается
   * при каждом вызове — тест ломает и чинит его посреди сценария.
   */
  down?: boolean;
};

/** Откуда компании, их проекты и работа: смена источника кода не меняет. */
export type OpenPolisSource = ServiceSource | CompaniesSource;

/** Компания для `companies`: типы подсказывают поля там, где пишется пример. */
export const company = (example: CompanyExample): CompanyExample => example;

/** Проект для `projects` — так же. */
export const project = (example: ProjectExample): ProjectExample => example;

/**
 * Сколько ждать ответа, мс. Сервис сам ждёт людей до 3 с и отдаёт компанию без
 * имён: ждать столько же значило бы получить «недоступен» вместо неё.
 */
const PATIENCE = 5000;

/** Модуль «Полис» для сборки приложения: строка в списке модулей `ApiApp`. */
export function polis<U extends Identified>(
  source: OpenPolisSource,
): ModuleFactory<U> {
  return external(ExternalPolisModuleDef, source);
}

/** Модуль «Проекты» — так же. */
export function projects<U extends Identified>(
  source: OpenPolisSource,
): ModuleFactory<U> {
  return external(ExternalProjectsModuleDef, source);
}

/** Модуль «Труд» — так же: только чтения. */
export function labor<U extends Identified>(
  source: OpenPolisSource,
): ModuleFactory<U> {
  return external(ExternalLaborModuleDef, source);
}

/** Модуль «Отчётность» — так же: что сделано, день за днём. */
export function reports<U extends Identified>(
  source: OpenPolisSource,
): ModuleFactory<U> {
  return external(ExternalReportsModuleDef, source);
}

/** Модуль «Анкеты» — так же: спросить людей и собрать ответы. */
export function questionnaires<U extends Identified>(
  source: OpenPolisSource,
): ModuleFactory<U> {
  return external(ExternalQuestionnairesModuleDef, source);
}

/**
 * Модуль «Мероприятия»: кого позвали на код-ревью или в пару и кто помог.
 * Пока только живой сервис: примеров в памяти у него ещё нет.
 */
export function activities<U extends Identified>(
  source: ServiceSource,
): ModuleFactory<U> {
  return external(ExternalActivitiesModuleDef, source);
}

/**
 * В памяти расписания нет: конец срока видно при чтении, а задачи снимает этот
 * вызов — то же, что живой сервис делает раз в минуту сам. Для тестов
 * приложения; время — по его часам. Источник — тот же объект, что отдан
 * модулям.
 */
export function closeDueRounds(source: CompaniesSource): Promise<void> {
  return CompaniesTransport.closeDueRounds(source);
}

/** Модуль «История» — так же: что менялось в компании, проекте или задаче. */
export function history<U extends Identified>(
  source: OpenPolisSource,
): ModuleFactory<U> {
  return external(ExternalHistoryModuleDef, source);
}

/** Модуль «Приложения» — так же: какие приложения знает polis. */
export function apps<U extends Identified>(
  source: OpenPolisSource,
): ModuleFactory<U> {
  return external(ExternalAppsModuleDef, source);
}

function external<M extends AnyModuleDef, U extends Identified>(
  def: M,
  source: OpenPolisSource,
): ModuleFactory<U> {
  return {
    def,
    create: (deps) => {
      const { logger } = deps.app;
      const transport = transportOf<U>(source, deps);
      return remoteModule<M, U>(
        def,
        new ModuleApi(def, transport, logger),
        deps,
      );
    },
  };
}

function transportOf<U extends Identified>(
  source: OpenPolisSource,
  { app }: ModuleDeps,
) {
  if ('companies' in source) return CompaniesTransport.of(source, app);
  const service = new HttpCommandTransport<U>({
    url: source.url,
    app: source.app,
    logger: app.logger,
    timeoutMs: PATIENCE,
  });
  return new PausedTransport<U>(service, app.clock);
}

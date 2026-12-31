import { ExternalProjectsModuleDef } from '@polis/domain/projects/contract';
import { ExternalQuestionnairesModuleDef } from '@polis/domain/questionnaires/contract';
import { ExternalReportsModuleDef } from '@polis/domain/reports/contract';
import { POLIS_APP } from '@polis/kernel';
import type { Published } from 'dmg-core/app';

/**
 * Издатель событий polis для `FeedReader`. Приложение добавляет своё: `progress`
 * — закладку — и `resync` — сверку после пропуска.
 */
export const polisEvents: Published = {
  name: POLIS_APP,
  modules: [
    ExternalProjectsModuleDef,
    ExternalReportsModuleDef,
    ExternalQuestionnairesModuleDef,
  ],
};

import {
  ExternalQuestionnairesModuleDef,
  QuestionnairesModuleDef,
  RoundNoticeEvents,
} from '@polis/domain/questionnaires/contract';
import { type Clock, route } from 'dmg-core/app';
import { SqliteStore } from 'dmg-core/app/sqlite';

/**
 * База анкет: круги, ответы и вести о кругах — одной транзакцией (D-PL-44).
 * Объявление одно на всех: база помнит, что у неё есть исходящие, и открытая
 * без них — исключение.
 */
export const questionnairesStore = (spec: {
  readonly path: string;
  readonly clock: Clock;
}): SqliteStore =>
  new SqliteStore({
    ...spec,
    modules: [QuestionnairesModuleDef],
    outgoing: {
      modules: [ExternalQuestionnairesModuleDef],
      routes: [
        route(RoundNoticeEvents.closed, ({ payload: { app } }) => ({ app })),
      ],
    },
  });

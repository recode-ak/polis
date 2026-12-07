/**
 * Вход `dmg-core graph` (`bun run graph`): документ графа приложения
 * `.dmg/graph.json`. Поставщиков графа сверх домена добавляй в `providers`.
 */
import { PolisAppDef } from '@polis/domain';
import type { GraphApp } from 'dmg-core/graph';

export default { def: PolisAppDef } satisfies GraphApp;

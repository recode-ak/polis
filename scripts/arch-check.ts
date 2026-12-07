/**
 * `bun run arch:check` — контрактные проверки архитектуры (`ArchChecker`):
 * состав приложения (`AppDef`, поставщики с правилами и слоями) — из входа
 * графа `polis.graph.ts`, каталоги слоёв — из `.dmg/config.json`
 * (`GenLayout.dirs()`, `layerDirs()`), раннеры-процессы — списком; файл
 * входа графа (`graphEntry`) — его замыкание импортов не доходит до
 * реализаций (ARC-16).
 * Выход 1 — есть нарушения. `--strict` — незаполненные `TODO` в описаниях
 * Def тоже нарушения (MAN-01).
 */
import { join } from 'node:path';
import { type ArchApp, reportArchCheck } from 'dmg-core/arch';
import { GenLayout } from 'dmg-core/gen';
import PolisGraph from './polis.graph';

const root = join(import.meta.dir, '..');
const layout = await GenLayout.read(root);

const app: ArchApp = {
  ...PolisGraph,
  entry: 'contract',
  project: root,
  layout: layout.dirs(),
  layers: layout.layerDirs(),
  runners: [join(root, 'runners/cli/src')],
  graphEntry: join(root, 'scripts/polis.graph.ts'),
};

// Незаполненные TODO в Def — предупреждения; --strict делает их нарушениями.
process.exitCode = reportArchCheck([app], (line) => console.log(line), {
  strict: process.argv.includes('--strict'),
});

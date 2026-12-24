/**
 * `bun run arch:check` — контрактные проверки архитектуры (`ArchChecker`):
 * состав приложения (`AppDef`, поставщики с правилами и слоями) — из входа
 * графа `polis.graph.ts`, каталоги слоёв — из `.dmg/config.json`
 * (`GenLayout.dirs()`, `layerDirs()`), раннеры-процессы — списком; файл
 * входа графа — `graph.app` того же конфига: его замыкание импортов не
 * доходит до реализаций (ARC-16, D-140). Реестры долга сверяет с кодом
 * `DebtChecker` (ARC-12).
 * Выход 1 — есть нарушения. `--strict` — незаполненные `TODO` в описаниях
 * Def тоже нарушения (MAN-01).
 */
import { join } from 'node:path';
import {
  type ArchApp,
  DebtChecker,
  type DebtLayout,
  reportArchCheck,
} from 'dmg-core/arch';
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
  runners: ['cli', 'client', 'service'].map((name) =>
    join(root, 'runners', name, 'src'),
  ),
};

const DEBT_MD = 'docs/roadmap/debt.md';
const DEBT_LAYOUT: DebtLayout = {
  code: [
    '{platform,backend,runners}/*/src/**/*.ts',
    'connect/src/**/*.ts',
    'scripts/**/*.ts',
  ],
  registries: { code: DEBT_MD, tests: DEBT_MD, product: DEBT_MD },
};

/** Нарушения учёта долга строками отчёта. */
async function debtReport(): Promise<string[]> {
  const input = await DebtChecker.read(root, DEBT_LAYOUT);
  return new DebtChecker({
    idPrefix: 'C-DEBT',
    tempMarkers: { skip: ['scripts/**'] },
    registryPaths: DEBT_LAYOUT.registries,
  }).report(input);
}

// Незаполненные TODO в Def — предупреждения; --strict делает их нарушениями.
const code = reportArchCheck([app], (line) => console.log(line), {
  strict: process.argv.includes('--strict'),
});
const debt = await debtReport();
console.log(`arch:check долг: нарушений — ${debt.length}`);
for (const line of debt) console.log(line);
process.exitCode = debt.length > 0 ? 1 : code;

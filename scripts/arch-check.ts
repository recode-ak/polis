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
  runners: [join(root, 'runners/cli/src')],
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
  // Реестры долга — разделы одного файла, а проверка ждёт текст каждого
  // отдельно. Раздела нет — пустой текст: проверка назовёт его нарушением.
  const sections = (input.registries.code ?? '').split(/^## /m);
  const section = (series: string) =>
    sections.find((text) => text.includes(`**Серия:** \`${series}-<n>\``)) ??
    '';
  return new DebtChecker({
    idPrefix: 'C-DEBT',
    tempMarkers: { skip: ['scripts/**'] },
    registryPaths: DEBT_LAYOUT.registries,
  }).report({
    ...input,
    registries: {
      code: section('C-DEBT'),
      tests: section('T-DEBT'),
      product: section('D-DEBT'),
    },
  });
}

// Незаполненные TODO в Def — предупреждения; --strict делает их нарушениями.
const code = reportArchCheck([app], (line) => console.log(line), {
  strict: process.argv.includes('--strict'),
});
const debt = await debtReport();
console.log(`arch:check долг: нарушений — ${debt.length}`);
for (const line of debt) console.log(line);
process.exitCode = debt.length > 0 ? 1 : code;

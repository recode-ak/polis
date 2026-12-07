/**
 * `bun run arch:check` — контрактные проверки архитектуры (`ArchChecker`):
 * состав приложения (`AppDef`, поставщики с правилами и слоями) — из входа
 * графа `polis.graph.ts`, каталоги слоёв — из `.dmg/config.json`
 * (`GenLayout.dirs()`, `layerDirs()`), раннеры-процессы — списком; файл
 * входа графа (`graphEntry`) — его замыкание импортов не доходит до
 * реализаций (ARC-16). Учёт долга — `./arch-debt` (ARC-12).
 * Выход 1 — есть нарушения. `--strict` — незаполненные `TODO` в описаниях
 * Def тоже нарушения (MAN-01).
 * @see conductor/debt/README.md
 */
import { join } from 'node:path';
import { type ArchApp, RULES_DOC, reportArchCheck } from 'dmg-core/arch';
import { GenLayout } from 'dmg-core/gen';
import { DEBT_CODE_MD, debtReport } from './arch-debt';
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
  debt: { root, code: DEBT_CODE_MD, idPrefix: 'C-DEBT' },
};

// Незаполненные TODO в Def — предупреждения; --strict делает их нарушениями.
const code = reportArchCheck([app], (line) => console.log(line), {
  strict: process.argv.includes('--strict'),
});

const debt = await debtReport(root);
console.log(`arch:check debt: нарушений — ${debt.length}`);
for (const line of debt) console.log(line);
// reportArchCheck уже напечатал ссылку, если нарушения были у приложения.
if (debt.length > 0 && code === 0) console.log(`Правила по ID: ${RULES_DOC}`);
process.exitCode = code === 0 && debt.length === 0 ? 0 : 1;

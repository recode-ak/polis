/**
 * Учёт долга для `arch:check` — `DebtChecker` по реестрам `conductor/debt/`
 * (ARC-12): маркеры долга в коде пакетов и скриптов против записей реестров.
 * @see conductor/debt/README.md
 */
import { DebtChecker, type DebtLayout } from 'dmg-core/arch';

/** Реестр долга кода от корня проекта (`DebtChecker` и `ArchApp.debt`). */
export const DEBT_CODE_MD = 'conductor/debt/code.md';

/**
 * Раскладка долга: исходники пакетов (с тестами в `src`) и скрипты без их
 * тестов — в них маркеры долга встречаются как данные.
 */
export const DEBT_LAYOUT: DebtLayout = {
  code: ['{platform,backend,runners}/*/src/**/*.ts', 'scripts/**/*.ts'],
  exclude: ['scripts/**/*.test.ts'],
  registries: {
    code: DEBT_CODE_MD,
    tests: 'conductor/debt/tests.md',
    product: 'conductor/debt/product.md',
  },
};

/** Нарушения учёта долга в проекте с корнем `root`; пусто — нарушений нет. */
export async function debtReport(root: string): Promise<string[]> {
  return new DebtChecker({
    idPrefix: 'C-DEBT',
    tempMarkers: { skip: ['scripts/**'] },
    registryPaths: DEBT_LAYOUT.registries,
  }).report(await DebtChecker.read(root, DEBT_LAYOUT));
}

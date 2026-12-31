import { describe, expect, it } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Вход open-polis/tasks-ui: что получает приложение и чего не касается сервис.

const ROOT = join(import.meta.dir, '../..');
const read = (path: string) =>
  JSON.parse(readFileSync(join(ROOT, path), 'utf8')) as {
    exports: Record<string, string>;
    files: string[];
    dependencies: Record<string, string>;
    peerDependencies: Record<string, string>;
    peerDependenciesMeta: Record<string, { optional?: boolean }>;
  };

/** Собранный вход: чужое внутри, `dmg-ui` — ссылкой, если до него дошли. */
const built = async (entry: string) => {
  const { outputs } = await Bun.build({
    entrypoints: [join(ROOT, entry)],
    target: 'bun',
    external: ['dmg-ui', 'dmg-ui/*'],
  });
  return (await Promise.all(outputs.map((one) => one.text()))).join('');
};

describe('вход open-polis/tasks-ui', () => {
  it('отдаёт заготовку — модули, экраны, уведомления, место вида, код и представления — и кирпичи', async () => {
    const entry = await import('./tasks-ui');

    expect(Object.keys(entry).sort()).toEqual([
      'AuthoredTasksScreenDef',
      'GiveTaskStoryDef',
      'HandleTaskStoryDef',
      'MyReportsScreenDef',
      'MyTasksScreenDef',
      'NewReportScreenDef',
      'NewTaskScreenDef',
      'OwnTasks',
      'RecordDoneStoryDef',
      'ReportScreenDef',
      'ReportsUiModuleDef',
      'TaskFactVo',
      'TaskFactsVo',
      'TaskKindSocketDef',
      'TaskOpenedNotificationDef',
      'TaskPlaces',
      'TaskRefusals',
      'TaskRefusedNotificationDef',
      'TaskScreenDef',
      'TaskSettledNotificationDef',
      'TaskWords',
      'TasksUiModuleDef',
      'ViewAuthoredTasksStoryDef',
      'ViewMyTasksStoryDef',
      'appendFacts',
      'factLines',
      'reportsChatViews',
      'reportsCodes',
      'stillWaits',
      'taskActions',
      'tasksChatViews',
      'tasksCodes',
    ]);
  });

  it('назван в пакете, исходники в нём едут', () => {
    const { exports, files } = read('package.json');

    expect(exports['./tasks-ui']).toBe('./connect/src/tasks-ui.ts');
    expect(existsSync(join(ROOT, exports['./tasks-ui'] ?? ''))).toBe(true);
    expect(files).toContain('platform/tasks-ui/src');
    expect(files).toContain('platform/tasks-ui/package.json');
  });

  // Диапазон — один раз, в корне: приложению его говорит он.
  it.each([
    ['package.json', '>=0.66.0'],
    ['platform/tasks-ui/package.json', '*'],
  ])(
    'dmg-ui в %s — необязательный peer %s, а не зависимость',
    (path, range) => {
      const { dependencies, peerDependencies, peerDependenciesMeta } =
        read(path);

      expect(dependencies['dmg-ui']).toBeUndefined();
      expect(peerDependencies['dmg-ui']).toBe(range);
      expect(peerDependenciesMeta['dmg-ui']).toEqual({ optional: true });
    },
  );

  it.each([
    'connect/src/index.ts',
    'connect/src/polis.ts',
    'connect/src/projects.ts',
    'connect/src/labor.ts',
    'connect/src/history.ts',
    'connect/src/apps.ts',
    'runners/service/src/main.ts',
    'runners/cli/src/main.ts',
  ])('%s до dmg-ui не доходит', async (entry) => {
    expect(await built(entry)).not.toMatch(/from ?["']dmg-ui/);
  });

  it('а сам вход — доходит: проверка выше не пустая', async () => {
    expect(await built('connect/src/tasks-ui.ts')).toMatch(/from ?["']dmg-ui/);
  });
});

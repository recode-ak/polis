import { describe, expect, it } from 'bun:test';
import { MemoryLogger } from 'dmg-core/testing';
import { AppCodeLoaders } from 'dmg-ui';
import { AppChatViews } from 'dmg-ui/chat-ui';
import {
  ChatExamples,
  ExampleLimits,
  MemoryMessenger,
} from 'dmg-ui/chat-ui/testing';
import { ArchReport, UiScene } from 'dmg-ui/testing/fixtures';
import * as entry from '../index';
import { GardenUiAppDef, GardenUiSetDef } from '../tasks-ui.fixture';
import { DONE, DoneUiAppDef, DoneUiSetDef } from './reports.fixture';

// Модуль целиком: граф приложения с «Отчётностью» и без неё.

const broken = (...[set, apps]: Parameters<typeof UiScene.appOf>) =>
  ArchReport.of(UiScene.appOf(set, apps)).lines.filter((line) =>
    line.startsWith('UI-'),
  );

describe('модуль polisReports', () => {
  it('в графе приложения, которое его подключило, нарушений нет', () => {
    expect(broken(DoneUiSetDef, [DoneUiAppDef])).toEqual([]);
  });

  it('не подключил — «Отчётность» в AppDef не нужна, граф прежний', () => {
    const { modules } = GardenUiSetDef.app;

    expect(modules.map(({ name }) => name)).not.toContain('reports');
    expect(broken(GardenUiSetDef, [GardenUiAppDef])).toEqual([]);
  });

  it('имя своё, уведомлений и мест нет, экраны задач на него не ведут', () => {
    const { name, suppliedBy, notifications, sockets, plugs } =
      entry.ReportsUiModuleDef;

    expect({ name, suppliedBy, notifications, sockets, plugs }).toEqual({
      name: 'polisReports',
      suppliedBy: 'open-polis',
      notifications: [],
      sockets: [],
      plugs: [],
    });
    expect(entry.TasksUiModuleDef.screens.map((one) => one.name)).toEqual([
      'myTasks',
      'task',
      'authoredTasks',
      'newTask',
    ]);
  });

  it('примеры всех экранов есть и влезают в сообщение', async () => {
    const examples = await ChatExamples.collect({
      set: DoneUiSetDef,
      codes: AppCodeLoaders.ofSet(DoneUiSetDef, DONE.codes(new MemoryLogger())),
    });
    const views = AppChatViews.ofSet(DoneUiSetDef, DONE.views());

    expect(
      new ExampleLimits(examples).check(
        views,
        MemoryMessenger.editing().capabilities,
      ),
    ).toEqual([]);
    for (const { name, examples } of entry.ReportsUiModuleDef.screens) {
      expect([name, Object.keys(examples).length > 1]).toEqual([name, true]);
    }
  });
});

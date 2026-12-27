import { describe, expect, it } from 'bun:test';
import {
  ChatExamples,
  ExampleLimits,
  MemoryMessenger,
} from 'dmg-ui/chat-ui/testing';
import { ArchReport, UiScene } from 'dmg-ui/testing/fixtures';
import * as entry from './index';
import {
  GardenUiAppDef,
  GardenUiSetDef,
  gardenCodes,
  gardenViews,
} from './tasks-ui.fixture';

// Модуль целиком: граф приложения, которое его подключило, и что оно получает.

describe('модуль polisTasks', () => {
  it('в графе приложения нарушений нет', () => {
    const report = ArchReport.of(
      UiScene.appOf(GardenUiSetDef, [GardenUiAppDef]),
    );

    expect(report.lines.filter((line) => line.startsWith('UI-'))).toEqual([]);
  });

  it('команду, вход и пункт меню не занимает: их даёт приложение', () => {
    const { name, suppliedBy, plugs } = entry.TasksUiModuleDef;

    expect({ name, suppliedBy, plugs }).toEqual({
      name: 'polisTasks',
      suppliedBy: 'open-polis',
      plugs: [],
    });
  });

  it('примеры всех экранов и уведомлений влезают в сообщение', async () => {
    const examples = await ChatExamples.collect({
      set: GardenUiSetDef,
      codes: gardenCodes(),
    });
    const { capabilities } = MemoryMessenger.editing();

    expect(
      new ExampleLimits(examples).check(gardenViews(), capabilities),
    ).toEqual([]);
  });

  it('у каждого экрана и уведомления есть пример', () => {
    const { screens, notifications } = entry.TasksUiModuleDef;

    for (const { name, examples } of [...screens, ...notifications]) {
      expect([name, Object.keys(examples).length > 0]).toEqual([name, true]);
    }
  });
});

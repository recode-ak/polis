import { expect, it } from 'bun:test';
import { PolisModuleDef } from './polis';

// Состояние polis внешний модуль не показывает: он описан для чужих сборок.

it('договор: внешний модуль, три чтения, никого не зовёт; с экрана — только getPolis', () => {
  const { external, dependsOn, useCases } = PolisModuleDef;

  expect({ external, dependsOn }).toEqual({ external: true, dependsOn: [] });
  expect(
    useCases.map(({ name, type, visible, calls }) => ({
      name,
      type,
      visible,
      calls,
    })),
  ).toEqual([
    { name: 'getPolis', type: 'query', visible: true, calls: [] },
    { name: 'getPolisHistory', type: 'query', visible: false, calls: [] },
    { name: 'listPolises', type: 'query', visible: false, calls: [] },
  ]);
});

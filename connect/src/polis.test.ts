import { expect, it } from 'bun:test';
import { PolisModuleDef as InnerModuleDef } from '@polis/domain/polis/contract';
import { PolisModuleDef } from './polis';

// Состояние polis внешний модуль не показывает: он описан для чужих сборок.

it('договор: внешний модуль, никого не зовёт; открыто всё с экрана, кроме регистрации, хозяина и того, что зовут «Проекты»', () => {
  const { external, dependsOn, useCases } = PolisModuleDef;

  expect({ external, dependsOn }).toEqual({ external: true, dependsOn: [] });
  const closed = [
    ...['registerPolis', 'setOwnerApp', 'closePolis'],
    'setPolisKind',
  ];
  const inner = InnerModuleDef.useCases
    .map(({ name }) => String(name))
    .filter((name) => !closed.includes(name));
  expect(useCases.map(({ name }) => String(name)).sort()).toEqual(inner.sort());
  for (const { name, visible, calls } of useCases) {
    expect({ name, visible, calls }).toEqual({
      name,
      visible: true,
      calls: [],
    });
  }
});

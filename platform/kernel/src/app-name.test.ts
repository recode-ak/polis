import { describe, expect, it } from 'bun:test';
import { IssueText } from 'dmg-core';
import * as v from 'valibot';
import { APPS, AppName, isLedFrom } from './app-name';

describe('AppName: приложения', () => {
  it('четыре приложения, у каждого имя и подпись', () => {
    expect(APPS).toEqual([
      { name: 'polis', label: 'Open Polis' },
      { name: 'open-users', label: 'Open Users' },
      { name: 'open-school', label: 'Open School' },
      { name: 'u7-dev', label: 'U7 Dev' },
    ]);
  });

  it('вход берёт каждое имя из списка', () => {
    for (const { name } of APPS) expect(v.parse(AppName, name)).toBe(name);
  });

  it.each(['openschool', 'Open-School', ' polis', ''])(
    'имени «%s» в списке нет — отказ называет верные',
    (name) => {
      const { issues = [] } = v.safeParse(AppName, name);

      expect(issues.map((issue) => IssueText.of(AppName, issue))).toEqual([
        'Нужно одно из значений: polis, open-users, open-school, u7-dev',
      ]);
    },
  );
});

describe('isLedFrom: из какого приложения меняют полис, который ведёт open-school', () => {
  it.each([
    ['это хозяин', 'open-school', true],
    ['команда polis', 'cli', true],
    ['другое приложение', 'u7-dev', false],
    ['похожее имя', 'Open-School', false],
    ['приложение себя не назвало', undefined, false],
  ])('%s', (_, app, led) => {
    expect(isLedFrom('open-school', app)).toBe(led);
  });
});

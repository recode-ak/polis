import { expect, it } from 'bun:test';
import { pastTopics } from './past-topics';

const told = (projectId: string, ...topics: [string, number][]) => ({
  told: () => topics.map(([topic, at]) => ({ projectId, topic, at })),
});

it('темы проекта с этого момента: новые сверху, одно дело — один раз, нынешним именем', () => {
  const sessions = [
    told('p', ['Меню', 5], ['Вход на сайт', 20], ['Старое', 4]),
    told('p', [' вход  на Сайт', 30], ['Выкатка', 25]),
    told('other', ['Чужое', 40]),
  ];
  expect(pastTopics(sessions, 'p', 5)).toEqual([
    ' вход  на Сайт',
    'Выкатка',
    'Меню',
  ]);
  expect(pastTopics(sessions, 'p', 31)).toEqual([]);
});

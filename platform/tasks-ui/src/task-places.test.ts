import { describe, expect, it } from 'bun:test';
import { TaskPlaces } from './task-places';
import {
  APP,
  dec,
  IVAN,
  inside,
  joined,
  listed,
  member,
  PETR,
  POLIS,
  person,
  polis,
  quit,
  SCHOOL,
  VERA,
} from './tasks-ui.fixture';

const places = new TaskPlaces({ app: APP, personId: VERA.personId });

describe('Куда и кому поручить', () => {
  it('читать — то, что не стоит в другом: внутренние придут в его ответе', () => {
    const all = [listed(POLIS), listed(SCHOOL, { parentId: POLIS.polisId })];

    expect(places.toRead(all)).toEqual([POLIS.polisId]);
  });

  it('куда — свои открытые полисы, где человек член, и вложенные', () => {
    const closed = { at: dec(3), basis: 'сделали' };
    const all = [
      polis('Чужая компания', {
        ownerApp: 'school',
        inside: [
          inside('Свой внутри чужой'),
          inside('Закрытый', { closed }),
          inside('Чужой', { ownerApp: 'school' }),
          inside('Ничей', { ownerApp: undefined }),
          inside('Без меня', { members: [member(IVAN)] }),
          inside('Люди не названы', { members: undefined }),
        ],
      }),
      polis('Бюро'),
      polis('Закрытая', { closed }),
    ];

    expect(places.where(all)).toEqual([
      expect.objectContaining({ name: 'Свой внутри чужой' }),
      { polisId: polis('Бюро').polisId, name: 'Бюро' },
    ]);
  });

  it('кому — члены и нынешние участники, по имени; сам — «Ты»', () => {
    const { personId } = person('без имени');
    const buro = polis('Бюро', {
      members: [member(VERA), member(IVAN), member({ personId })],
    });
    const participants = [joined(PETR), quit(person('Ушедший'))];

    expect(places.people(buro, { participants })).toEqual([
      { personId: IVAN.personId, name: 'Иван' },
      { personId, name: 'Имя неизвестно' },
      { personId: PETR.personId, name: 'Пётр' },
      { personId: VERA.personId, name: 'Ты' },
    ]);
  });

  it('ушёл и вернулся — ему поручить можно', () => {
    const back = joined(PETR);
    const [now] = back.periods;
    const [past] = quit(PETR).periods;
    const again = { ...back, periods: [past, now].flatMap((one) => one ?? []) };

    expect(
      places.people(polis('Бюро', { members: [] }), { participants: [again] }),
    ).toHaveLength(1);
  });

  it.each(['school', undefined])(
    'хозяин полиса — %s: места нет, людей не назвать',
    (ownerApp) => {
      expect(
        places.people(polis('Бюро', { ownerApp }), { participants: [] }),
      ).toBeUndefined();
    },
  );
});

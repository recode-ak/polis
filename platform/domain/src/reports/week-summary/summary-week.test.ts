import { describe, expect, it } from 'bun:test';
import { testUuid } from 'dmg-core/testing';
import { DeedsStand, on } from '../deeds/deeds.fixture';
import { composeWeeks, type SentWeek } from './summary-week';

/** Складывает неделю, как задание, только без хранилища: место → неделя. */
const compose = (stand: DeedsStand, sent: readonly SentWeek[] = []) =>
  new Map(
    composeWeeks({ ...stand.week().standing(), sent }).map((week) => [
      week.place.goalId ?? week.place.polisId,
      week,
    ]),
  );
const about = (polisId: string, goalId?: string, said = {}): SentWeek => ({
  ...{ polisId, goalId, text: 'Прошли урок', at: on(18), ...said },
});

describe('composeWeeks', () => {
  it('отчёт — у проекта и цели, на любой глубине; у компании и подразделения нет', () => {
    const of = new DeedsStand();
    const help = of.polis('department', 'Поддержка', of.company);
    const stream = of.polis('project', 'Поток', of.site);
    const pay = of.goal('Оплата');
    const refund = of.goal('Возврат', { goalId: pay });
    of.note(help, 'Ответили', on(12));
    expect([...compose(of).keys()].toSorted()).toEqual(
      [of.site, stream, pay, refund].toSorted(),
    );
  });

  it('без движения — тихая; запись внутри оживляет и то, что над ней', () => {
    const of = new DeedsStand();
    const [pay, search] = [of.goal('Оплата'), of.goal('Поиск')];
    const refund = of.goal('Возврат', { goalId: pay });
    of.note(refund, 'Вернули', on(12));
    const weeks = compose(of);
    const quiet = [of.site, pay, refund, search].map(
      (id) => weeks.get(id)?.quiet,
    );
    expect(quiet).toEqual([false, false, false, true]);
  });

  it('работа в проекте внутри — движение внешнего: его неделя не тихая и со строкой', () => {
    const of = new DeedsStand();
    const stream = of.polis('project', 'Поток', of.site);
    const lesson = of.goal('Урок', { in: stream });
    expect(compose(of).get(of.site)?.quiet).toBe(true);
    of.note(lesson, 'Провели', on(12));
    const { quiet, deeds } = compose(of).get(of.site) ?? {};
    expect(quiet).toBe(false);
    expect(deeds?.projects).toMatchObject([{ polisId: stream }]);
    expect(deeds).not.toHaveProperty('steps');
  });

  it('завели после конца недели: без записей недели нет, с записью — есть', () => {
    const of = new DeedsStand();
    const late = { since: on(20) };
    const [empty, noted] = [of.goal('Отпуск', late), of.goal('Отчёт', late)];
    of.note(noted, 'Начали', on(12));
    const weeks = compose(of);
    expect(weeks.has(empty)).toBe(false);
    expect(weeks.get(noted)).toMatchObject({
      ...{ quiet: false, entered: [{ kind: 'work' }] },
      deeds: { state: { step: 'started', at: on(20) }, count: 1 },
    });
  });

  it('вошли записи самого места и всего внутри, и вложенного проекта', () => {
    const of = new DeedsStand();
    const stream = of.polis('project', 'Поток', of.site);
    const [pay, search] = [of.goal('Оплата'), of.goal('Поиск')];
    of.note(of.site, 'Решили', on(12));
    of.note(stream, 'Начали', on(12));
    of.note(pay, 'Сверили', on(13));
    of.note(of.company, 'Собрались', on(13));
    const weeks = compose(of);
    const id = (text: string, when: number) => testUuid(`${text} ${when}`);
    const entered = (place: string) => weeks.get(place)?.entered;
    expect(entered(of.site)?.map((one) => one.id)).toEqual([
      ...[id('Решили', on(12)), id('Начали', on(12)), id('Сверили', on(13))],
    ]);
    expect(entered(pay)).toEqual([{ kind: 'work', id: id('Сверили', on(13)) }]);
    expect(entered(search)).toEqual([]);
  });

  it('помеченное молчит: своей недели нет', () => {
    const of = new DeedsStand();
    const pay = of.goal('Оплата');
    of.mark(pay);
    expect([...compose(of).keys()]).toEqual([of.site]);
  });
});

describe('composeWeeks: неделю прислало приложение', () => {
  it('о месте — своей недели у него нет, а в строке проекта — начало присланной', () => {
    const of = new DeedsStand();
    const [pay, search] = [of.goal('Оплата'), of.goal('Поиск')];
    const weeks = compose(of, [about(of.site, pay)]);
    expect([...weeks.keys()].toSorted()).toEqual([of.site, search].toSorted());
    const row = weeks.get(of.site)?.deeds.goals?.find((g) => g.goalId === pay);
    expect(row?.brief).toBe('Прошли урок');
  });

  it('прислали две — в строке поздняя, в каком бы порядке ни пришли', () => {
    const of = new DeedsStand();
    const pay = of.goal('Оплата');
    const sent = [
      about(of.site, pay, { text: 'Поздняя', at: on(19) }),
      about(of.site, pay, { text: 'Ранняя' }),
    ];
    for (const both of [sent, sent.toReversed()]) {
      const [row] = compose(of, both).get(of.site)?.deeds.goals ?? [];
      expect(row?.brief).toBe('Поздняя');
    }
  });

  it('о человеке и стёртая — как не было', () => {
    const of = new DeedsStand();
    const pay = of.goal('Оплата');
    const weeks = compose(of, [
      about(of.site, pay, { personId: testUuid('вера') }),
      about(of.site, pay, { text: undefined }),
    ]);
    expect(weeks.has(pay)).toBe(true);
  });

  it('о цели, ставшей проектом, — это неделя проекта', () => {
    const of = new DeedsStand();
    const own = of.standing().deals.find((d) => d.ownPolisId === of.site);
    expect(compose(of, [about(of.company, own?.projectId)]).has(of.site)).toBe(
      false,
    );
  });

  it('о компании и подразделении — цели прямо в них своей недели не теряют', () => {
    const of = new DeedsStand();
    const help = of.polis('department', 'Поддержка', of.company);
    const goals = [
      of.goal('Урок', { in: of.company }),
      of.goal('Ответы', { in: help }),
    ];
    const weeks = compose(of, [about(of.company), about(help)]);
    expect(goals.map((id) => weeks.has(id))).toEqual([true, true]);
  });
});

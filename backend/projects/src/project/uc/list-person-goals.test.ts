import { beforeEach, describe, expect, it } from 'bun:test';
import { ListProjectsUcDef } from '@polis/domain/projects';
import { GuestCaller, ok } from 'dmg-core';
import { expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { AppTaskUcStand } from '../../task/uc/app-task-uc.fixture';
import { OTHER_POLIS } from '../../task/uc/task-uc.fixture';
import { ListProjectsUc } from './list-projects.uc';
import { MARAT, OLEG, POLIS, T0, T1, VERA } from './project-uc.fixture';

// Цели человека: `listProjects` с `personId` — по его задачам внутри цели.

let stand: AppTaskUcStand;
let uc: ListProjectsUc;
/** Сколько целей заведено: каждая следующая — позже. */
let made: number;
beforeEach(() => {
  made = 0;
  stand = new AppTaskUcStand();
  uc = new ListProjectsUc(stand.deps, stand.module);
});

/** Имена целей Веры, как их увидит гость. */
const goalsOfVera = async (more: object = {}) => {
  const input = { polisId: POLIS, personId: VERA, ...more };
  const res = await uc.handle(input, new GuestCaller(), TEST_TRACE);
  return expectOk(res).map(({ name }) => name);
};

/** Цель с этим именем; `closed` — остановлена. */
const goal = (name: string, closed = false) => {
  const uuid = testUuid(name);
  made += 1;
  stand.seedOther({ uuid, name, at: T0 + made }, (project) =>
    closed ? project.stop('Поток окончен', OLEG, T1) : ok(),
  );
  return { projectId: uuid, name };
};

describe('ListProjectsUc: цели человека', () => {
  it('урок открыт или закрыт любым исходом, цель открыта или закрыта — видна', async () => {
    stand.seedApp({ uuid: testUuid(1), goal: goal('А') });
    const [b, c] = [goal('Б'), goal('В', true)];
    stand.seedApp({ uuid: testUuid(2), goal: b }, (t) => t.close('done', T1));
    stand.seedApp({ uuid: testUuid(3), goal: c }, (t) =>
      t.close('cancelled', T1),
    );
    expect(await goalsOfVera()).toEqual(['А', 'Б', 'В']);
  });

  it('поручение: исполнитель участвует, позванный и чужой — нет', async () => {
    const personIds = [VERA, OLEG];
    stand.seedTask({ uuid: testUuid(1), goal: goal('Её'), assigneeId: VERA });
    stand.seedTask({ uuid: testUuid(2), goal: goal('Зовут'), personIds });
    stand.seedTask({ uuid: testUuid(3), goal: goal('Чужая') });
    stand.seedTask({ uuid: testUuid(4), goal: goal('Взяла'), personIds }, (t) =>
      t.take(VERA, T1),
    );
    expect(await goalsOfVera()).toEqual(['Её', 'Взяла']);
  });

  it('две задачи в цели — цель одна; задача вне целей ничего не добавляет', async () => {
    const site = goal('Сайт');
    for (const no of [1, 2]) stand.seedApp({ uuid: testUuid(no), goal: site });
    stand.seedApp({ uuid: testUuid(3) });
    goal('Без задач');
    expect(await goalsOfVera()).toEqual(['Сайт']);
  });

  it('цель передали в другой полис: закрытые уроки остались за прежним, а видна она в новом', async () => {
    const moved = { polisId: OTHER_POLIS, goal: goal('Сайт') };
    stand.seedApp({ uuid: testUuid(1), ...moved }, (t) => t.close('done', T1));
    // И наоборот: цель ушла отсюда, а её задача — нет.
    const gone = { projectId: testUuid('ушла'), name: 'Ушла' };
    stand.seedApp({ uuid: testUuid(2), goal: gone });
    expect(await goalsOfVera()).toEqual(['Сайт']);
  });

  it('поручили другому — прежний исполнитель в цели не участвует', async () => {
    const task = { uuid: testUuid(1), goal: goal('Сайт'), assigneeId: VERA };
    const other = { assigneeId: OLEG, reason: 'Вера занята' };
    stand.seedTask(task, (t) => t.assign(other, MARAT, T1));
    expect(await goalsOfVera()).toEqual([]);
    expect(await goalsOfVera({ personId: OLEG })).toEqual(['Сайт']);
  });

  it('ведёт цель, но задач в ней нет — это не её цель; никого — пусто', async () => {
    stand.seed();
    expect(await goalsOfVera()).toEqual([]);
    expect(await goalsOfVera({ personId: testUuid('никто') })).toEqual([]);
  });

  it('человека не назвали — все дела, а задачи не читаются', async () => {
    goal('Сайт');
    goal('Касса', true);
    stand.tasks.findByGoals = () => {
      throw new Error('задачи прочли');
    };
    expect(await goalsOfVera({ personId: undefined })).toEqual([
      'Сайт',
      'Касса',
    ]);
  });

  it('personId — не uuid: отказ входа', () => {
    const { input } = ListProjectsUcDef;
    const said = { polisId: POLIS, personId: 'Вера' };
    expect(input['~standard'].validate(said)).toHaveProperty('issues');
  });
});

import { beforeEach, describe, expect, it } from 'bun:test';
import { ClosePolisUcDef } from '@polis/domain/polis/contract';
import { GetProjectUcDef } from '@polis/domain/projects';
import { expectErr, expectOk } from 'dmg-core/testing';
import { createProjectsModule } from '../../projects.module';
import {
  as,
  fromApp,
  LEADER,
  MARAT,
  OLEG,
  POLIS,
  PROJECT,
  ProjectUcStand,
  T0,
  T1,
  TEAM,
  VERA,
} from './project-uc.fixture';

// Перенесённые заведение и закрытие: кто называет день и где он виден.

const OWNER = 'open-school';
const happened = { day: '2025-05-14', approximate: true, imported: true };
const reason = 'Передумали';
const NEW = {
  ...{ polisId: POLIS, name: 'Сайт', result: 'Работает', managerId: VERA },
};
const DATED = {
  createProject: NEW,
  completeProject: { projectId: PROJECT, words: 'Прошли курс' },
  stopProject: { projectId: PROJECT, reason },
  cancelProject: { projectId: PROJECT, reason },
};
const CLOSING = ['completeProject', 'stopProject', 'cancelProject'] as const;

let stand: ProjectUcStand;
beforeEach(() => {
  stand = new ProjectUcStand();
  stand.team(VERA, 'project', POLIS, { organizers: [VERA, MARAT] });
  stand.participants({});
  stand.owners = { [POLIS]: OWNER, [TEAM]: OWNER };
  stand.seed('accepted');
});

const act = (uc: string, input: object, app?: string, by = MARAT) =>
  createProjectsModule(stand.deps).dispatch(
    { uc, input } as never,
    as(by),
    fromApp(app),
  );

describe('день события у проекта', () => {
  it.each(Object.entries(DATED))(
    '%s: хозяин и команда — можно, день в записи',
    async (uc, input) => {
      for (const app of [OWNER, 'cli']) {
        stand.seed('accepted');
        const name = `Сайт ${app}`;
        const said = uc === 'createProject' ? { ...input, name } : input;
        expectOk(await act(uc, { ...said, happened }, app));
        expect(stand.recorded().at(-1)).toMatchObject({ at: T1, happened });
      }
    },
  );

  it.each(Object.entries(DATED))(
    '%s: чужой, безымянный, хозяин не назван, без «перенесено» — отказ',
    async (uc, input) => {
      const dated = { ...input, happened };
      for (const app of ['u7-dev', undefined]) {
        expectErr(await act(uc, dated, app), 'POLIS_OWNER_APP_OTHER');
      }
      const late = { ...input, happened: { day: happened.day } };
      expectErr(await act(uc, late, OWNER), 'INPUT_VALIDATION');
      stand.owners = {};
      for (const app of [OWNER, 'cli']) {
        expectErr(await act(uc, dated, app), 'POLIS_OWNER_APP_ABSENT');
      }
      const denied = await act(uc, dated, OWNER, OLEG);
      expectErr(denied, 'ACCESS_DENIED');
      stand.expectNothingWritten();
      expectOk(await act(uc, input, OWNER));
    },
  );

  it('id занят — раньше хозяина', async () => {
    stand.owners = {};
    const again = { ...NEW, projectId: PROJECT, happened };
    expectErr(await act('createProject', again, OWNER), 'PROJECT_ID_TAKEN');
  });

  it.each(CLOSING)(
    '%s: своему полису — тот же день, что у дела',
    async (uc) => {
      stand.seed('accepted', { ownPolisId: TEAM });
      expectOk(await act(uc, { ...DATED[uc], happened }, OWNER));
      const calls = stand.polis.received
        .filter(({ def }) => def === ClosePolisUcDef)
        .map(({ input }) => input);
      expect(calls).toMatchObject([{ polisId: TEAM, happened }]);
      const { closed } = stand.repo.restoredOrThrow(PROJECT).details();
      expect(closed).toMatchObject({ at: T1, happened });
    },
  );

  it('в ответе — оба дня заведения и закрытия', async () => {
    const made = { ...NEW, projectId: TEAM, happened };
    expectOk(await act('createProject', made, OWNER, LEADER));
    const stop = { projectId: TEAM, reason, happened };
    expectOk(await act('stopProject', stop, OWNER, LEADER));
    const read = async (projectId: string) =>
      expectOk(
        await createProjectsModule(stand.deps).dispatch(
          GetProjectUcDef.command({ projectId }),
          as(LEADER),
          fromApp(),
        ),
      );
    expect(await read(TEAM)).toMatchObject({
      ...{ since: T1, happened, closed: { at: T1, happened } },
    });
    const live = await read(PROJECT);
    expect(live.since).toBe(T0);
    expect(live).not.toHaveProperty('happened');
  });
});

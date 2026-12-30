import { beforeEach, describe, expect, it } from 'bun:test';
import { Trace, UserCaller } from 'dmg-core';
import {
  AwaitingBus,
  expectOk,
  MemoryLogger,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { App } from './app';

// Дела ведёт агент по поручению Нурболата — приложение целиком, данные на
// диске. Канал здесь назван в следе: в жизни его ставит сервер приёма.

const dir = useTempDir('app-agent-');
const LEADER = testUuid('nurbolat');
const nurbolat = { personId: LEADER, name: 'Нурболат' };

const act = async <T = { projectId: string }>(
  path: string,
  input: object,
  app = 'agent',
) => {
  const [module = '', uc = ''] = path.split('.');
  const people = [person({ uuid: LEADER, name: 'Нурболат', telegramId: 1001 })];
  const res = await new App(
    { mode: 'test', dataDir: dir().path, users: { people } },
    { bus: new AwaitingBus(), logger: new MemoryLogger() },
  ).dispatchByName(
    module,
    { uc, input },
    new UserCaller({ uuid: LEADER }),
    Trace.fromRequest({
      requestId: crypto.randomUUID(),
      channel: { name: app },
    }),
  );
  return expectOk(res) as T;
};

let polisId: string;
let outer: string;
beforeEach(async () => {
  const company = { name: 'gis-expert', leaderId: LEADER, basis: 'так решили' };
  ({ polisId } = await act<{ polisId: string }>(
    'polis.registerPolis',
    company,
    'cli',
  ));
  const project = { polisId, name: 'open-polis', result: 'Есть' };
  ({ projectId: outer } = await act(
    'projects.createProject',
    { ...project, managerId: LEADER },
    'cli',
  ));
});

type Said = { readonly records: readonly Readonly<Record<string, unknown>>[] };
const history = async (objectId: string) =>
  (await act<Said>('history.getHistory', { objectId })).records;

describe('дела ведёт агент: приложение целиком', () => {
  it('цель завёл, начал и сдал: в истории и у сдачи — человек и отметка', async () => {
    const goal = { goalId: outer, name: 'Релиз', result: 'Вышел' };
    const { projectId } = await act('projects.addGoal', goal);
    await act('projects.startGoal', { projectId });
    const sent = { ready: 'Собран', where: 'тег' };
    await act('projects.submitGoal', { projectId, ...sent });

    const records = await history(projectId);
    expect(records).toMatchObject(
      ['created', 'goalStarted', 'goalSubmitted'].map((kind) => ({
        ...{ kind, by: nurbolat, agent: true },
      })),
    );
    const [first] = await history(outer);
    expect(first).not.toHaveProperty('agent');

    const { nested } = await act<{ nested: object }>('projects.getProject', {
      projectId,
    });
    expect(nested).toMatchObject({ submission: { by: nurbolat, agent: true } });
    const awaiting = await act<readonly object[]>(
      'projects.listAwaitingGoals',
      { polisId },
    );
    expect(awaiting).toMatchObject([{ submission: { agent: true } }]);
  });
});

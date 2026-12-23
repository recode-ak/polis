import { expect } from 'bun:test';
import { GetPolisUcDef, PolisModuleDef } from '@polis/domain/polis/contract';
import { ProjectAr, ProjectsModuleDef } from '@polis/domain/projects';
import {
  GetPeopleUcDef,
  type People,
  UsersModuleDef,
} from '@polis/domain/users/contract';
import { ok, UserCaller } from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import {
  expectOk,
  StubFacade,
  testAppContext,
  testUuid,
} from 'dmg-core/testing';
import type { ProjectsDeps } from '../../projects.module';
import { ProjectRepoFake } from '../project.repo.fake';

export const LEADER = testUuid('nurbolat');
/** Ведёт проект. */
export const VERA = testUuid('vera');
/** Член компании, проекта не ведёт. */
export const OLEG = testUuid('oleg');
export const POLIS = testUuid('polis');
export const PROJECT = testUuid('project');
export const T0 = Date.UTC(2026, 11, 23);
export const T1 = Date.UTC(2027, 1, 1);

const NAMES: Readonly<Record<string, string>> = {
  [LEADER]: 'Нурболат',
  [VERA]: 'Вера',
  [OLEG]: 'Олег',
};

const NO_FIELD = 'Такого поля нет; день и автора записи ставит система';

/** Поле, которого у действия нет, и ответ на него. */
export const noField = (path: string) => ({
  extra: { [path]: 90 },
  issue: { path, message: NO_FIELD },
});

/** Чем нельзя дополнить вход любой команды. */
export const REJECTED_FIELDS = ['at', 'by', 'percent'].map(noField);

/** Ответ полю текста, где пусто. */
export const noText = (path: string) => ({
  path,
  message: 'Нужен текст: пустое не подходит',
});

/** Ответ полю в одну строку, где строк две. */
export const oneLine = (path: string) => ({
  path,
  message: 'Текст в одну строку, без табуляции и служебных знаков',
});

export const as = (uuid: string) => new UserCaller({ uuid });

/** Состояния стадии 1, до которых стенд доводит проект. */
type Reached = 'next' | 'started' | 'submitted' | 'accepted';

/** Стенд операций модуля: компания Нурболата, в ней Вера и Олег. */
export class ProjectUcStand {
  readonly module = ProjectsModuleDef;
  readonly repo = new ProjectRepoFake();
  readonly polis = new StubFacade(PolisModuleDef);
  readonly users = new StubFacade(UsersModuleDef);
  readonly ctx = testAppContext({ at: T1 });
  readonly deps: ProjectsDeps = {
    app: this.ctx.app,
    facades: new ModuleFacades([this.polis, this.users]),
    projectRepo: this.repo,
  };

  constructor() {
    this.members(LEADER, VERA, OLEG);
    this.users.answer(GetPeopleUcDef, ({ personIds }) => {
      const people: People['people'] = [];
      const unknown: string[] = [];
      for (const uuid of personIds) {
        const name = NAMES[uuid];
        if (name === undefined) unknown.push(uuid);
        else people.push({ uuid, name });
      }
      return ok({ people, unknown });
    });
  }

  /** Кто сейчас в компании; руководит всегда Нурболат. */
  members(...ids: string[]): void {
    this.polis.answer(GetPolisUcDef, () =>
      ok({
        polisId: POLIS,
        name: 'u7-dev',
        since: T0,
        leader: { personId: LEADER },
        members: ids.map((personId) => ({
          person: { personId },
          since: T0,
          voice: false,
        })),
      }),
    );
  }

  /** Проект Веры с одной стадией в названном состоянии — записан раньше. */
  seed(state: Reached = 'next', extra: { customer?: string } = {}): ProjectAr {
    const input = {
      uuid: PROJECT,
      polisId: POLIS,
      name: 'open-polis',
      result: 'Любая компания живёт полисом',
      managerId: VERA,
      ...extra,
    };
    const project = expectOk(ProjectAr.create(input, LEADER, T0));
    const stage = { name: 'Замысел', result: 'Текст', check: 'Прочесть' };
    expectOk(project.addStage(stage, VERA, T0));
    if (state !== 'next') expectOk(project.startStage(1, VERA, T0));
    if (state === 'submitted' || state === 'accepted') {
      const done = { stage: 1, ready: 'Текст готов', where: 'docs/concept.md' };
      expectOk(project.submitStage(done, VERA, T0));
    }
    if (state === 'accepted') {
      expectOk(project.acceptStage({ stage: 1, words: 'да' }, LEADER, T0));
    }
    this.repo.seed(project.snapshot());
    return project;
  }

  /** Отказ ничего не оставил: ни записи проекта, ни события. */
  expectNothingWritten(): void {
    expect(this.repo.saved).toEqual([]);
    expect(this.ctx.published).toEqual([]);
  }
}

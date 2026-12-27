import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { TaskAr } from '@polis/domain/projects';
import {
  type DomainError,
  type Identified,
  type Result,
  SystemCaller,
} from 'dmg-core';
import { expectOk, testUuid } from 'dmg-core/testing';
import {
  as,
  LEADER,
  MARAT,
  OLEG,
  POLIS,
  polisAnswer,
  T0,
  TEAM,
  VERA,
} from '../../project/uc/project-uc.fixture';
import { OTHER_POLIS, TASK, TaskUcStand } from './task-uc.fixture';

/** Ведёт u7-dev и gis-expert. */
export const SCHOOL = 'open-school';
/** Ведёт «Команду». */
export const DEV = 'u7-dev';
/** Полис, которого никто не ведёт. */
export const FREE = testUuid('free-polis');
export const NOWHERE = testUuid('no-such-polis');

const from = { module: 'lessons', kind: 'job', name: 'sync' } as const;
/** Приложение само: человека за вызовом нет. */
export const ALONE = new SystemCaller<Identified>(from);
/** Приложение, когда его операцию позвал человек. */
export const BEHIND = new SystemCaller<Identified>(from, as(OLEG));

const NAMES: Readonly<Record<string, string>> = {
  ...{ [POLIS]: 'u7-dev', [OTHER_POLIS]: 'gis-expert' },
  ...{ [TEAM]: 'Команда', [FREE]: 'Ничей' },
};

export const KIND = 'joinRequest';
/** Что школа говорит о заявке. */
export const request = {
  ...{ key: 'group-1', refs: { groupId: 'g1' }, text: 'Заявка в группу' },
  ...{ personIds: [VERA, OLEG], polisId: POLIS },
};

type Seed = Partial<Omit<Parameters<typeof TaskAr.createByApp>[0], 'uuid'>> & {
  readonly uuid?: string;
  readonly app?: string;
  readonly at?: number;
};
type Act = (task: TaskAr) => Result<unknown, DomainError>;

/** Стенд операций приложения: полисов несколько, у каждого свой хозяин. */
export class AppTaskUcStand extends TaskUcStand {
  /** Закрытые полисы. */
  readonly shut = new Set<string>();

  constructor() {
    super();
    this.owners = { [POLIS]: SCHOOL, [OTHER_POLIS]: SCHOOL, [TEAM]: DEV };
    this.polis.answer(GetPolisUcDef, (input) => {
      const polisId = 'polisId' in input ? input.polisId : '';
      const name = NAMES[polisId];
      if (name === undefined) return PolisErrors.NOT_FOUND.err({ polisId });
      const closed = this.shut.has(polisId)
        ? { at: T0, basis: 'Поток окончен' }
        : undefined;
      const members = [LEADER, VERA, OLEG, MARAT];
      const polis = this.owned({ polisId, name, closed });
      return polisAnswer(polis, members, [LEADER, MARAT]);
    });
  }

  /** Заявка, которую школа открыла раньше; `acts` — что с ней сделали. */
  seedApp(
    { uuid = TASK, app = SCHOOL, at = T0, ...more }: Seed = {},
    ...acts: readonly Act[]
  ): TaskAr {
    const input = { uuid, kind: KIND, ...request, ...more };
    const task = expectOk(TaskAr.createByApp(input, app, at));
    for (const act of acts) expectOk(act(task));
    this.tasks.seed(task.snapshot());
    return task;
  }

  /** Записанные задачи: ключ, состояние и версия, по порядку записи. */
  written() {
    return this.tasks.saved.map(({ app, state, version }) => [
      ...[app?.key, state, version],
    ]);
  }
}

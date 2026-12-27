import { expect } from 'bun:test';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
  ListPolisesUcDef,
} from '@polis/domain/polis/contract';
import { TaskAr, type TaskGoal } from '@polis/domain/projects';
import { type DomainError, ok, type Result } from 'dmg-core';
import { expectOk, testUuid } from 'dmg-core/testing';
import {
  GULNARA,
  LEADER,
  MARAT,
  OLEG,
  POLIS,
  ProjectUcStand,
  polisAnswer,
  T0,
  VERA,
} from '../../project/uc/project-uc.fixture';

export const TASK = testUuid('task');
/** Другой полис: у него свои «Текущие». */
export const OTHER_POLIS = testUuid('other-polis');

type Seed = {
  readonly uuid?: string;
  readonly polisId?: string;
  /** Цель, в которой задача; нет — «Текущие». */
  readonly goal?: TaskGoal;
  readonly text?: string;
  readonly due?: string;
  readonly authorId?: string;
  readonly assigneeId?: string;
  /** Список вместо исполнителя: задача ждёт, кто возьмёт. */
  readonly personIds?: readonly string[];
  readonly at?: number;
};

/** Шаг, который был до проверяемого; отказ — ошибка стенда. */
type Act = (task: TaskAr) => Result<unknown, DomainError>;

/**
 * Стенд операций над задачами: в полисе Нурболат и Марат — организаторы, Вера
 * и Олег — члены, Гульнара — участница.
 */
export class TaskUcStand extends ProjectUcStand {
  constructor() {
    super();
    this.participants({ [POLIS]: [GULNARA] });
    const about = { kind: 'company', since: T0, withVoice: 1, withoutVoice: 0 };
    const leader = { personId: LEADER };
    this.polis.answer(ListPolisesUcDef, () =>
      ok([
        { polisId: POLIS, name: 'u7-dev', leader, ...about },
        { polisId: OTHER_POLIS, name: 'gis-expert', leader, ...about },
      ]),
    );
  }

  /** Полис закрыт, люди в нём прежние. */
  closePolis(): void {
    const closed = { at: T0, basis: 'Проект «Запуск» выполнен' };
    const polis = { polisId: POLIS, name: 'u7-dev', closed };
    const members = [LEADER, VERA, OLEG, MARAT];
    this.polis.answer(GetPolisUcDef, () =>
      polisAnswer(this.owned(polis), members, [LEADER, MARAT]),
    );
  }

  /** Был участником и ушёл: период с концом. */
  gone(personId: string): void {
    const period = {
      periodId: testUuid('period'),
      came: { at: T0, how: 'added' },
      gone: { at: T0, how: 'left' },
    };
    this.polis.answer(GetParticipantsUcDef, () =>
      ok({ participants: [{ person: { personId }, periods: [period] }] }),
    );
  }

  /** Задача Веры, делает её Олег, если не назван список; `acts` — что с ней успели сделать. */
  seedTask(input: Seed = {}, ...acts: readonly Act[]): TaskAr {
    const { authorId = VERA, at = T0, ...said } = input;
    const content = {
      ...{ uuid: TASK, polisId: POLIS },
      ...(!said.personIds && { assigneeId: OLEG }),
      text: 'Позвонить в типографию',
      ...said,
    };
    const task = expectOk(TaskAr.create(content, authorId, at));
    for (const act of acts) expectOk(act(task));
    this.tasks.seed(task.snapshot());
    return task;
  }

  /** Состояние и версия записанной задачи. */
  stored(uuid = TASK) {
    const { state, version } = this.tasks.restoredOrThrow(uuid).snapshot();
    return { state, version };
  }

  override expectNothingWritten(): void {
    super.expectNothingWritten();
    expect(this.tasks.saved).toEqual([]);
  }
}

import { ExternalGetTaskUcDef } from '@polis/domain/projects/contract';
import {
  type AnyEventDef,
  CoreErrors,
  type EventOf,
  ok,
  type Result,
  type SerializedResult,
  UserCaller,
} from 'dmg-core';
import { InProcEventBus } from 'dmg-core/app';
import { MemoryLogger, testEnvelope } from 'dmg-core/testing';
import { AppCodeLoaders, type UiRecord } from 'dmg-ui';
import { UiNotifier } from 'dmg-ui/server';
import { ReadStub } from 'dmg-ui/testing';
import {
  APP,
  CONTEXT,
  codeModules,
  GardenUiAppDef,
  POLIS,
  type Task,
} from '../tasks-ui.fixture';

/** Где и на каком языке читает получатель. */
export const place = { locale: 'ru-RU', timeZone: 'Asia/Oral' };

/** polis не ответил. */
export const silent = () =>
  CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'projects' });

/** polis отказал причиной, которой приложение не знает. */
export const refusedAnew = () =>
  CoreErrors.SERVICE_REFUSED.err({ service: 'projects', code: 'TASK_NEW' });

/** Общее у трёх вестей о задаче. */
export const about = (task: Task) => ({
  app: APP,
  taskId: task.taskId,
  polisId: POLIS.polisId,
});

/** Чтения кода уведомления: на `getTask` — этот ответ. */
export const stub = (
  answer: Result<Task, never> | ReturnType<typeof silent | typeof refusedAnew>,
) => new ReadStub().answer(ExternalGetTaskUcDef, answer);

/** Чем кончилось для уведомителя; прочие записи — ход чтения. */
const ENDS: readonly UiRecord['kind'][] = ['notified', 'skipped', 'refused'];

/** Весть прошла через уведомитель: чем кончилось и что в журнале приложения. */
export const journal = async <E extends AnyEventDef>(
  event: E,
  payload: EventOf<E>['payload'],
  answer: SerializedResult,
) => {
  const logger = new MemoryLogger();
  const bus = new InProcEventBus(logger);
  const ended = Promise.withResolvers<UiRecord['kind']>();
  new UiNotifier({
    app: GardenUiAppDef,
    codes: AppCodeLoaders.of(GardenUiAppDef, codeModules(logger)),
    dispatch: { dispatch: async () => answer },
    callers: { resolve: async (uuid) => ok(new UserCaller({ uuid })) },
    people: { place: async () => CONTEXT },
    delivery: { deliver: async () => 'delivered' },
    observer: {
      record: ({ kind }) => {
        if (ENDS.includes(kind)) ended.resolve(kind);
      },
    },
    context: { bus, logger },
  }).start();
  bus.publish(testEnvelope(event, payload));
  const end = await ended.promise;
  // Запись наблюдателя идёт раньше строки журнала.
  await Bun.sleep(0);
  return { end, levels: logger.records.map(({ level }) => level) };
};

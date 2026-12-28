import { serializeError } from 'dmg-core';
import type { Logger } from 'dmg-core/app';
import type { PlugShowOf, PlugsPort } from 'dmg-ui';
import { TaskKindSocketDef } from './task-kind.socket';
import type { TaskSummary } from './words/task-words';

/** Карточка задачи приложения: одна дорога для экрана и для уведомления. */
export const TaskCard = {
  /**
   * Показ; `none` — карточки у вида нет или она упала: причина в логе, а о
   * задаче человек всё равно узнает; `undefined` — решать нечего.
   */
  async of(
    { kind, key, refs, since, expiresAt }: NonNullable<TaskSummary['app']>,
    plugs: PlugsPort,
    logger: Logger,
  ): Promise<PlugShowOf<typeof TaskKindSocketDef> | 'none' | undefined> {
    if (!plugs.keys(TaskKindSocketDef).includes(kind)) return 'none';
    try {
      return await plugs.show(TaskKindSocketDef, kind, {
        key,
        refs,
        since,
        ...(expiresAt === undefined ? {} : { expiresAt }),
      });
    } catch (error) {
      logger.error('polisTasks', 'Карточка вида задачи упала', {
        kind,
        key,
        ...serializeError(error),
      });
      return 'none';
    }
  },
} as const;

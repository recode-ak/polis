import type { PlugShowOf, PlugsPort } from 'dmg-ui';
import { TaskKindSocketDef } from './task-kind.socket';
import type { TaskSummary } from './words/task-words';

/** Карточка задачи приложения: одна дорога для экрана и для уведомления. */
export const TaskCard = {
  /** Показ; `none` — карточки у вида нет; `undefined` — решать нечего. */
  async of(
    { kind, key, refs, since, expiresAt }: NonNullable<TaskSummary['app']>,
    plugs: PlugsPort,
  ): Promise<PlugShowOf<typeof TaskKindSocketDef> | 'none' | undefined> {
    if (!plugs.keys(TaskKindSocketDef).includes(kind)) return 'none';
    return plugs.show(TaskKindSocketDef, kind, {
      key,
      refs,
      since,
      ...(expiresAt === undefined ? {} : { expiresAt }),
    });
  },
} as const;

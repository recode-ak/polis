import type { AnyModuleDef } from 'dmg-core';
import type { Outbox } from 'dmg-core/app';

export type SplitOutboxDeps = {
  /** Чьи события: вести — те, что объявлены `exposed`. */
  readonly modules: readonly AnyModuleDef[];
  /** Записи о прошлом: файл событий, реакции. */
  readonly records: Outbox;
  /** Вести приложениям; нет — уносить их некуда, и они отсеиваются. */
  readonly notices?: Outbox | undefined;
};

/**
 * Одна разводка событий на все сборки: запись остаётся здесь, весть уходит
 * приложениям и в «Историю» не попадает. Сначала записи: не легли — нет и
 * вести о том, чего не записано.
 */
export class SplitOutbox implements Outbox {
  private readonly shared: ReadonlySet<string>;

  constructor(private readonly deps: SplitOutboxDeps) {
    this.shared = new Set(
      deps.modules
        .flatMap(({ aggregates }) => aggregates)
        .flatMap(({ events }) => Object.values(events))
        .filter(({ exposed }) => exposed)
        .map(({ name }) => name),
    );
  }

  async put(envelopes: Parameters<Outbox['put']>[0]): Promise<void> {
    const { records, notices } = this.deps;
    const own = envelopes.filter(({ name }) => !this.shared.has(name));
    const given = envelopes.filter(({ name }) => this.shared.has(name));
    if (own.length > 0) await records.put(own);
    if (given.length > 0) await notices?.put(given);
  }
}

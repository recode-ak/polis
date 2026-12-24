import type { CutVo } from './session.state';

/** Что взято из части: ответ приёма. */
export type AcceptedPart = {
  readonly kept: number;
  readonly next: number;
  readonly turns: { readonly projectId: string; readonly count: number }[];
  readonly dropped: {
    readonly outside: number;
    readonly known: number;
    readonly broken: number;
  };
  readonly cut: CutVo[];
};

import type { CutVo } from '@polis/kernel';
import type {
  ChunkVo,
  ReplyVo,
  SessionAgent,
  WorkTextVo,
} from './session.state';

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

/** Разобранный кусок, каким его забирает «Труд»: без слов сессии. */
export type ParsedWork = {
  readonly sessionId: string;
  readonly workId: ChunkVo['uuid'];
  readonly personId: string;
  readonly projectId: string;
  readonly agent: SessionAgent;
  readonly turns: {
    readonly startedAt: number;
    readonly endedAt: number;
    readonly nextReplyAt?: number;
    readonly reply?: ReplyVo['source'];
    readonly onlyReply?: true;
  }[];
  /** Стадия, которую назвал агент. */
  readonly stage?: number;
  readonly parsedAt: number;
  readonly model?: string;
  readonly text?: WorkTextVo;
  readonly cut: CutVo[];
};

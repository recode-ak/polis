import type { ReplyVo, SessionAgent } from './session.state';

/** Чья сессия: по этим трём полиса узнаёт её в следующей части. */
export type SessionSource = {
  readonly personId: string;
  readonly agent: SessionAgent;
  readonly session: string;
};

/** Что агент сделал по этому пути: правка, команда оболочки (cd, git), чтение. */
export type PathAction = {
  /** Полный путь на машине человека. */
  readonly path: string;
  readonly kind: 'edit' | 'shell' | 'read';
};

/** Реплика, как она лежит в файле, — ещё не очищенная. */
export type SaidReply = ReplyVo & {
  /** Послана, пока агент работал: такую агент пишет иначе, а бывает — дважды. */
  readonly queued: boolean;
};

/** Строка файла, которая двигает ход; прочие до домена не доходят. */
export type SessionLine = {
  /** Байт от начала части, с которого строка начинается. */
  readonly offset: number;
  /** Номер строки у агента: у копии сессии он тот же. */
  readonly line: string;
  readonly at: number;
  /** Нет — строка агента. */
  readonly reply?: SaidReply;
  readonly answers: readonly string[];
  readonly actions: readonly PathAction[];
};

/** Часть файла, разобранная читателем агента. */
export type ReadPart = {
  readonly lines: readonly SessionLine[];
  /** Байт от начала части, где кончилась последняя целая строка. */
  readonly end: number;
  /** Где начинались строки, которые не разобрать. */
  readonly broken: readonly number[];
  /** Каталог запуска; нет — в строках его не назвали. */
  readonly launch?: string;
};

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
export type SaidReply = ReplyVo;

/** Запись агента о сделанном, как она лежит в файле, — ещё не очищенная. */
export type SaidNote = {
  /** «компания/проект», у вложенной цели — «компания/проект/цель». */
  readonly project: string;
  /** Проект назвал сам агент, а не каталог. */
  readonly explicit?: true;
  readonly stage?: number;
  readonly text: string;
  readonly blocker?: string;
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
  /** Агент делал и то, чего по путям не видно: команда без каталога, сеть. */
  readonly elsewhere?: true;
  /** Записи агента в выводе инструмента: ими кончается ход. */
  readonly notes?: readonly SaidNote[];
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

import { testUuid } from 'dmg-core/testing';
import { ProjectDirs } from './project-dirs';
import { SessionAr } from './session.ar';
import { type OpenTurn, SessionPart } from './session-part';
import type {
  PathAction,
  ReadPart,
  SaidNote,
  SaidReply,
  SessionLine,
} from './session-part.types';

export const POLIS = testUuid('polis-project');
export const SCHOOL = testUuid('school-project');
/** Вложенная в `studio/polis`. */
export const GOAL = testUuid('nested-goal');
export const PERSON = testUuid('person');
export const T0 = Date.UTC(2027, 0, 11, 5);
export const MINUTE = 60_000;
export const FILE = 'main.jsonl';

/** `/w/alien` не назван: работа в нём чужая. */
const DIRS = [
  { dir: '/w/polis', project: 'studio/polis' },
  { dir: '/w/school', project: 'studio/school' },
];

const OPEN = [
  { address: 'studio/polis', projectId: POLIS },
  { address: 'studio/school', projectId: SCHOOL },
];
const dirs = new ProjectDirs(DIRS, OPEN);

/** Каждая строка образца занимает столько байт. */
export const STEP = 10;

type Row = Omit<SessionLine, 'offset' | 'line'>;

/** Реплика человека на `minute`-й минуте. */
export const said = (
  minute: number,
  text = 'сделай',
  reply: Partial<SaidReply> = {},
): Row => ({
  at: T0 + minute * MINUTE,
  reply: { source: 'human', text, ...reply },
  answers: [],
  actions: [],
});

/** Агент ответил или правил файл в `dir`. */
export const work = (
  minute: number,
  dir?: 'polis' | 'school' | 'alien',
  answers: readonly string[] = [],
  kind: PathAction['kind'] = 'edit',
): Row => ({
  at: T0 + minute * MINUTE,
  answers,
  actions: dir ? [{ path: `/w/${dir}/a.ts`, kind }] : [],
});

/** Агент записал работу проекта `studio/<project>`. */
export const noted = (
  minute: number,
  project: string,
  text: string,
  note: Partial<SaidNote> = {},
): Row => ({
  ...work(minute),
  notes: [{ project: `studio/${project}`, text, ...note }],
});

/** Агент запустил то, чего по путям не видно. */
export const ran = (minute: number, answers: readonly string[] = []): Row => ({
  ...work(minute, undefined, answers),
  elsewhere: true,
});

/** Файл сессии: строки по `STEP` байт, номера — `l0`, `l1`… */
export class SampleFile {
  private readonly broken: readonly number[];

  constructor(
    private readonly rows: readonly (Row | 'broken')[],
    private readonly launch: string | null = '/w/polis',
    private readonly owners = dirs,
  ) {
    this.broken = rows.flatMap((row, i) => (row === 'broken' ? [i] : []));
  }

  /** Тот же файл, когда этих проектов среди открытых уже нет. */
  withoutProjects(): SampleFile {
    return new SampleFile(this.rows, this.launch, new ProjectDirs(DIRS, []));
  }

  /** Тот же файл, когда закрыли только `studio/school`. */
  withoutSchool(): SampleFile {
    const open = OPEN.filter(({ projectId }) => projectId !== SCHOOL);
    return new SampleFile(this.rows, this.launch, new ProjectDirs(DIRS, open));
  }

  /** Тот же файл, когда внутри `studio/polis` с этой минуты идёт вложенная. */
  withGoal(minute: number): SampleFile {
    const goal = {
      ...{ projectId: GOAL, address: 'studio/polis/goal', goalId: POLIS },
      aloneSince: T0 + minute * MINUTE,
    };
    const owners = new ProjectDirs(DIRS, [...OPEN, goal]);
    return new SampleFile(this.rows, this.launch, owners);
  }

  /**
   * Строки с `from` по `to`, не включая: номера считаются в строках. `open` —
   * что о незаконченном ходе помнит сервер.
   */
  part(
    from = 0,
    to = this.rows.length,
    file = FILE,
    open?: OpenTurn,
  ): SessionPart {
    const lines = this.rows.flatMap((row, i): SessionLine[] =>
      row === 'broken' || i < from || i >= to
        ? []
        : [{ ...row, offset: (i - from) * STEP, line: `l${i}` }],
    );
    const read: ReadPart = {
      lines,
      end: (to - from) * STEP,
      broken: this.broken
        .filter((i) => i >= from && i < to)
        .map((i) => (i - from) * STEP),
      ...(this.launch !== null && { launch: this.launch }),
    };
    return new SessionPart({
      agent: 'claude-code',
      file,
      from: from * STEP,
      read,
      dirs: this.owners,
      open,
    });
  }
}

export const newSession = (session = 's-1') => {
  const created = SessionAr.create(
    {
      uuid: testUuid(session),
      personId: PERSON,
      agent: 'claude-code',
      session,
    },
    T0,
  );
  if (!created.ok) throw new Error('образец не создан');
  return created.value;
};

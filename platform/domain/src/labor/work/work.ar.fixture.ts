import { expectOk, testUuid } from 'dmg-core/testing';
import { type CreateWork, WorkAr } from './work.ar';

export const T0 = Date.UTC(2027, 0, 11, 9);
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const ANN = testUuid('ann');
export const OLEG = testUuid('oleg');
export const PROJECT = testUuid('project');

type Turn = CreateWork['turns'][number];

/** Момент на `minute`-й минуте. */
export const at = (minute: number) => T0 + minute * MINUTE;

/** Ход с `from`-й по `to`-ю минуту; без реплики — агент работал сам. */
export const turn = (
  from: number,
  to: number,
  { next, ...rest }: Partial<Turn> & { next?: number } = {},
): Turn => ({
  startedAt: at(from),
  endedAt: at(to),
  ...(next !== undefined && { nextReplyAt: at(next) }),
  ...rest,
});

/** Ход с репликой человека; `next` — минута следующей. */
export const said = (
  from: number,
  to: number,
  part: Parameters<typeof turn>[2] = {},
) => turn(from, to, { reply: 'human', ...part });

/** Запись с этими ходами; записана через час после `T0`. */
export const work = (
  name: string,
  turns: readonly Turn[],
  part: Partial<CreateWork> = {},
  recordedAt = T0 + HOUR,
) =>
  expectOk(
    WorkAr.create(
      {
        uuid: testUuid(name),
        sessionId: testUuid('session'),
        personId: ANN,
        projectId: PROJECT,
        agent: 'claude-code',
        turns: [...turns],
        parsedAt: T0,
        model: 'm-1',
        text: { topic: 'Вход', phrase: `сделано ${name}` },
        cut: [],
        ...part,
      },
      recordedAt,
    ),
  );

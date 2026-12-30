import { Database } from 'bun:sqlite';
import { beforeEach, describe, expect, it } from 'bun:test';
import { NOTHING, type OpenRound, RoundAr } from '@polis/domain/questionnaires';
import { expectOk, testUuid, useTempDir } from 'dmg-core/testing';
import {
  ALIEN,
  BY_MENTOR,
  BY_STUDENT,
  MENTOR,
  openInput,
  POLIS,
  SCHOOL,
  SECOND,
  STUDENT,
  T0,
  T1,
  T2,
  thanksInput,
} from '../questionnaires.fixture';
import type { AboutFilter, RoundFilter } from '../round/round.repo';
import { questionnairesStore } from './questionnaires.store';
import { RoundSqliteRepo } from './round.sqlite-repo';

const dir = useTempDir('questionnaires-lists-');
const file = () => dir().file('questionnaires.db');
let repo: RoundSqliteRepo;
beforeEach(() => {
  const store = questionnairesStore({ path: file(), clock: () => T0 });
  repo = new RoundSqliteRepo(store);
});

const nameOf = new Map<string, string>();
const rowId = (name: string, askedId: string) => testUuid(`${name}-${askedId}`);

/** Круг со своими строками; `input` — чьи листы и люди. */
function round(
  name: string,
  {
    at = T0,
    input = openInput,
    ...more
  }: Partial<OpenRound> & {
    at?: number;
    input?: typeof openInput;
  } = {},
): RoundAr {
  const { roundId: _, ...rest } = input;
  const uuid = testUuid(name);
  nameOf.set(uuid, name);
  const asked = input.asked.map((each) => ({
    ...{ ...each, askedId: rowId(name, each.askedId) },
  }));
  const named = { ...rest, uuid, asked, app: SCHOOL, ...more } as OpenRound;
  return expectOk(RoundAr.create(named, at));
}
const keep = (...rounds: RoundAr[]) =>
  repo.store.commit(
    rounds.map((each) => repo.writeOf(each)),
    [],
  );
const closed = (made: RoundAr, at: number) => {
  expectOk(made.close('Вернулся', at));
  return made;
};
const occasion = (kind: string, key: string) => ({ kind, key, label: 'Повод' });
const listed = async (filter: RoundFilter, at = T2) =>
  (await repo.findListed(filter, at)).map(({ uuid }) => nameOf.get(uuid));
const withAnswers = async (filter: AboutFilter, at = T2) =>
  (await repo.findWithAnswers(filter, at)).map(({ uuid }) => nameOf.get(uuid));

describe('findListed', () => {
  it('новые сверху: закрытые по концу, открытые по открытию; равные — новый выше', async () => {
    await keep(
      closed(round('ended-last'), T2 + 5),
      round('opened', { at: T1 }),
      closed(round('ended-first'), T1 - 1),
      round('due', { expiresAt: T1 + 1 }),
      round('opened-too', { at: T1 }),
    );
    expect(await listed({}, T2 + 9)).toEqual([
      ...['ended-last', 'due', 'opened-too', 'opened', 'ended-first'],
    ]);
    // Срок ещё не вышел: место — по открытию.
    expect(await listed({}, T1)).toEqual([
      ...['ended-last', 'opened-too', 'opened', 'ended-first', 'due'],
    ]);
  });

  it('каждое условие отбирает само, вместе — все сразу', async () => {
    const [here, there] = [POLIS, testUuid('there')];
    await keep(
      round('week', { occasion: occasion('week', 'w1') }),
      round('week-2', { polisId: there, occasion: occasion('week', 'w2') }),
      round('course', { occasion: occasion('course', 'w1') }),
      round('u7', { app: 'u7-dev', occasion: occasion('week', 'w3') }),
      round('mine', {
        occasion: occasion('week', 'w4'),
        asked: [
          {
            ...{ ...openInput.asked[1], askedId: testUuid('mine-row') },
            ...{ personId: ALIEN, wordsOf: { name: 'Г', personId: SECOND } },
          },
        ] as never,
      }),
    );
    const same = async (filter: RoundFilter, ...names: string[]) =>
      expect((await listed(filter)).toSorted()).toEqual(names.toSorted());
    await same({ app: 'u7-dev' }, 'u7');
    await same({ polisIds: [there] }, 'week-2');
    await same(
      { polisIds: [here, there] },
      ...['week', 'week-2', 'course', 'u7', 'mine'],
    );
    await same({ kind: 'course' }, 'course');
    await same({ keys: ['w2', 'w3'] }, 'week-2', 'u7');
    await same({ kind: 'week', keys: ['w1'] }, 'week');
    // Кто записывает, а не чьи слова.
    await same({ askedPersonId: ALIEN }, 'mine');
    await same({ askedPersonId: SECOND });
    await same({ askedPersonId: MENTOR }, 'week', 'week-2', 'course', 'u7');
    await same({ app: 'u7-dev', polisIds: [there] });
    for (const none of [{ polisIds: [] }, { keys: [] }, { aboutIds: [] }]) {
      await same(none);
    }
  });

  it('открыт ли и когда кончился: срок считается, хотя конец не записан', async () => {
    await keep(
      round('open'),
      round('due', { expiresAt: T1 }),
      closed(round('app'), T0 + 1),
    );
    const open = (at: number) => listed({ open: true }, at);
    expect((await open(T1 - 1)).toSorted()).toEqual(['due', 'open']);
    expect(await open(T1)).toEqual(['open']);
    expect(await listed({ open: false }, T1 - 1)).toEqual(['app']);
    expect(await listed({ open: false }, T1)).toEqual(['due', 'app']);
    expect(await listed({ closedAfter: T0 }, T1)).toEqual(['due', 'app']);
    expect(await listed({ closedAfter: T0 + 1 }, T1)).toEqual(['due']);
    expect(await listed({ closedAfter: T0 + 1 }, T1 - 1)).toEqual([]);
    expect(await listed({ closedAfter: T1 }, T1)).toEqual([]);
  });

  it('о ком — только в закрытых, и о том, кто промолчал; о себе — не в счёт', async () => {
    const self = round('self');
    const said = [{ part: 'me', question: 'case', said: { words: 'Трудно' } }];
    const byStudent = rowId('self', BY_STUDENT);
    expectOk(self.finish(byStudent, { ...NOTHING, said }, T0));
    const sheets = thanksInput.sheets as OpenRound['sheets'];
    const only = self.snapshot().asked.slice(1);
    const alone = round('alone', {
      sheets,
      asked: only.map((each) => ({
        ...{ ...each, askedId: testUuid('alone-row') },
      })) as never,
    });
    expectOk(alone.finish(testUuid('alone-row'), { ...NOTHING, said }, T1));
    await keep(self, alone, round('due', { expiresAt: T1 }));
    expect(await listed({ aboutIds: [STUDENT] }, T1 - 1)).toEqual([]);
    expect(await listed({ aboutIds: [STUDENT] }, T1)).toEqual(['due']);
    expect(await listed({ aboutIds: [ALIEN, STUDENT] }, T1)).toEqual(['due']);
    expect(await listed({ aboutIds: [ALIEN] }, T1)).toEqual([]);
  });
});

describe('findWithAnswers', () => {
  const told = {
    ...NOTHING,
    said: [
      {
        ...{ part: 'students', personId: STUDENT, question: 'steps' },
        said: { options: ['always'] },
      },
    ],
  };
  const aboutSelf = {
    ...NOTHING,
    said: [{ part: 'me', question: 'case', said: { words: 'Трудно' } }],
  };

  it('закрытые, где о человеке сказано; полис и метка — по выбору', async () => {
    const [here, there, silent, open, self] = [
      round('here'),
      round('there', { polisId: testUuid('there') }),
      round('silent'),
      round('open', { expiresAt: T2 + 1 }),
      round('self'),
    ];
    for (const [name, made] of Object.entries({ here, there, open })) {
      expectOk(made.finish(rowId(name, BY_MENTOR), told, T0));
    }
    expectOk(self.finish(rowId('self', BY_STUDENT), aboutSelf, T0));
    closed(here, T1);
    closed(there, T2);
    closed(silent, T2);
    closed(self, T0);
    await keep(here, there, silent, open, self);
    const student = [STUDENT];
    expect(await withAnswers({ personIds: student })).toEqual([
      ...['there', 'here', 'self'],
    ]);
    expect(await withAnswers({ personIds: student }, T2 + 1)).toEqual([
      ...['open', 'there', 'here', 'self'],
    ]);
    expect(
      await withAnswers({ personIds: student, polisIds: [POLIS] }),
    ).toEqual(['here', 'self']);
    const byMark = (asCodes: string[]) =>
      withAnswers({ personIds: student, asCodes });
    expect(await byMark(['mentor', 'student'])).toEqual(['there', 'here']);
    expect(await byMark(['mentor'])).toEqual([]);
    expect(await byMark([])).toEqual([]);
    expect(await withAnswers({ personIds: [MENTOR] })).toEqual([]);
    expect(await withAnswers({ personIds: [] })).toEqual([]);
  });

  it('круг переписан — строки рядом прежние, а не вдвое', async () => {
    const made = round('again');
    await keep(made);
    const changed = RoundAr.restore(made.snapshot());
    expectOk(changed.finish(rowId('again', BY_MENTOR), told, T1));
    await keep(changed);
    const db = new Database(file(), { readonly: true });
    const rows = db.query('SELECT person, code, said FROM about').all();
    db.close();
    expect(rows).toEqual([{ person: STUDENT, code: 'student', said: 1 }]);
  });
});

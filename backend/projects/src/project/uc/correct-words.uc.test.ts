import { beforeEach, describe, expect, it } from 'bun:test';
import type { ProjectAr } from '@polis/domain/projects';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { CorrectWordsUc } from './correct-words.uc';
import {
  as,
  LEADER,
  noText,
  OLEG,
  OUTER,
  PROJECT,
  ProjectUcStand,
  T0,
  T1,
  VERA,
} from './project-uc.fixture';

let stand: ProjectUcStand;
let uc: CorrectWordsUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new CorrectWordsUc(stand.deps, stand.module);
});

/** Запись 3 — сдача Веры, 4 — приёмка Нурболата. */
const VALID = {
  projectId: PROJECT,
  record: 3,
  field: 'ready',
  text: 'Текст\nи цены',
};

const correct = (by = VERA, input: object = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

/** Проект записан раньше — и сам, и его события. */
async function store(project: ProjectAr) {
  const events = project.pullEvents().map((event) => ({
    ...event,
    eventId: crypto.randomUUID(),
    aggregateId: project.uuid,
  }));
  stand.repo.seed(project.snapshot());
  await stand.events.put(events);
}

/** Вложенная цель Веры: начата и сдана, а то и принята. */
const goal = (state: 'submitted' | 'accepted') => {
  const outer = { projectId: OUTER, name: 'Портал' };
  const inside = { goal: outer, order: 1 };
  const sent = { ready: 'Текст готов', where: 'docs/concept.md' };
  const yes = { words: 'да', basis: 'own' } as const;
  return stand.seedOther(
    { uuid: PROJECT, managerId: VERA, inside },
    (project) => project.startGoal(VERA, T0),
    (project) => project.submitGoal(sent, VERA, T0),
    ...(state === 'accepted'
      ? [(project: ProjectAr) => project.acceptGoal(yes, {}, LEADER, T0)]
      : []),
  );
};

const seed = (state: 'submitted' | 'accepted' = 'submitted') =>
  store(goal(state));

describe('CorrectWordsUc', () => {
  it('автор исправил сдачу: своим событием, день — часы; «Полис» не спрошен', async () => {
    await seed('accepted');

    expect(expectOk(await correct())).toEqual({});

    const said = { record: 3, field: 'ready', text: VALID.text };
    expect(stand.ctx.published).toMatchObject([
      {
        aggregateId: PROJECT,
        name: 'projects.project.wordsCorrected',
        payload: {
          ...{ no: 5, at: T1, by: VERA, ...said },
          was: { text: 'Текст готов' },
        },
      },
    ]);
    const project = stand.repo.restoredOrThrow(PROJECT);
    expect(project.snapshot().nested?.submission?.ready).toEqual({
      text: VALID.text,
      at: T1,
      previous: [{ text: 'Текст готов', at: T0 }],
    });
    expect(stand.polis.received).toEqual([]);
  });

  it('исправляют снова — от нынешних слов, а не от первых', async () => {
    await seed();
    expectOk(await correct());
    await stand.events.put(stand.ctx.published);

    expectErr(await correct(), 'PROJECT_NOTHING_CHANGED');
    expectOk(await correct(VERA, { text: 'Текст готов' }));

    expect(stand.ctx.published.at(-1)).toMatchObject({
      payload: { no: 5, record: 3, was: { text: VALID.text } },
    });
  });

  it('руководитель компании исправил свою приёмку: автор записи — он', async () => {
    await seed('accepted');
    const own = { record: 4, field: 'words', text: 'да, принято' };
    expectOk(await correct(LEADER, own));
    expect(stand.ctx.published).toMatchObject([
      { payload: { by: LEADER, record: 4, was: { text: 'да' } } },
    ]);
  });

  it('вышедший из компании свои слова исправит', async () => {
    await seed();
    stand.members(LEADER, OLEG);
    expectOk(await correct());
  });

  it('чужие слова — отказ права, даже организатору компании и словами, каких нет', async () => {
    await seed('accepted');
    const others = [
      await correct(LEADER),
      await correct(LEADER, { field: 'reason' }),
      await correct(VERA, { record: 4, field: 'words' }),
    ];
    for (const res of others) {
      expect(expectErr(res, 'ACCESS_DENIED').payload).toMatchObject({
        denyMessage: 'Исправить можно только свои слова.',
      });
    }
    stand.expectNothingWritten();
  });

  it('пустой текст — отказ', async () => {
    await seed();
    const rejected = [
      { extra: { text: ' ' }, issue: noText('text') },
      { extra: { text: undefined }, issue: noText('text') },
    ];
    for (const { extra, issue } of rejected) {
      const res = await correct(VERA, extra);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        issue,
      ]);
    }
    stand.expectNothingWritten();
  });

  it('каких слов у записей не бывает или не сказано, какие, — отказ по-русски', async () => {
    await seed();
    const other = await correct(VERA, { field: 'name' });
    expect(expectErr(other, 'INPUT_VALIDATION').payload.issues).toEqual([
      {
        path: 'field',
        message: 'Нужно одно из значений: reason, ready, where, words',
      },
    ]);
    const { field: _, ...unsaid } = VALID;
    const missing = await uc.handle(unsaid, as(VERA), TEST_TRACE);
    expect(expectErr(missing, 'INPUT_VALIDATION').payload.issues).toEqual([
      {
        path: 'field',
        message: 'Поле не заполнено',
      },
    ]);
    stand.expectNothingWritten();
  });

  it('нет проекта — PROJECT_NOT_FOUND', async () => {
    const projectId = testUuid('missing');
    const res = await correct(VERA, { projectId });
    expect(expectErr(res, 'PROJECT_NOT_FOUND').payload).toEqual({ projectId });
  });

  it('нет такой записи — PROJECT_RECORD_NOT_FOUND, а не «чужое»', async () => {
    await seed();
    const res = await correct(VERA, { record: 9 });
    expect(expectErr(res, 'PROJECT_RECORD_NOT_FOUND').payload).toEqual({
      record: 9,
    });
    stand.expectNothingWritten();
  });

  it('событие записи потеряно — исправлять нечего: PROJECT_RECORD_NOT_FOUND', async () => {
    goal('submitted');
    expectErr(await correct(), 'PROJECT_RECORD_NOT_FOUND');
    stand.expectNothingWritten();
  });

  it('причину правки не назвали — позже не добавить; у соседней правки она есть', async () => {
    const project = stand.seed();
    expectOk(project.changeDetails({ name: 'А' }, VERA, T0));
    const renamed = { name: 'Б', reason: 'опечатка' };
    expectOk(project.changeDetails(renamed, VERA, T0));
    await store(project);
    const why = { field: 'reason', text: 'иначе' };

    const absent = await correct(VERA, { ...why, record: 2 });
    expectErr(absent, 'PROJECT_WORDS_ABSENT');
    stand.expectNothingWritten();
    expectOk(await correct(VERA, { ...why, record: 3 }));

    expect(stand.recorded()).toMatchObject([
      { record: 3, was: { text: 'опечатка' } },
    ]);
  });

  it('слова закрытия исправляет автор — и в деле, и записью; не назвали — исправлять нечего', async () => {
    const closed = (words?: string) => {
      stand = new ProjectUcStand();
      uc = new CorrectWordsUc(stand.deps, stand.module);
      const project = stand.seed();
      const done = [words, undefined, undefined, true] as const;
      expectOk(project.complete(LEADER, T0, ...done));
      return store(project);
    };
    const own = { record: 2, field: 'words', text: 'Сайт открыт' };

    await closed('Готово');
    expectOk(await correct(LEADER, own));
    expect(stand.recorded()).toMatchObject([
      { ...own, by: LEADER, was: { text: 'Готово' } },
    ]);
    const { closed: seen } = stand.repo.restoredOrThrow(PROJECT).details();
    expect(seen?.words).toMatchObject({
      ...{ text: 'Сайт открыт', previous: [{ text: 'Готово' }] },
    });

    await closed();
    const absent = await correct(LEADER, own);
    expect(expectErr(absent, 'PROJECT_WORDS_ABSENT').payload).toEqual({
      ...{ record: 2, field: 'words' },
    });
    stand.expectNothingWritten();
  });

  it('у записи нет таких слов или они те же — отказ', async () => {
    await seed();
    const absent = await correct(VERA, { field: 'reason' });
    expect(expectErr(absent, 'PROJECT_WORDS_ABSENT').payload).toEqual({
      record: 3,
      field: 'reason',
    });
    const same = await correct(VERA, { text: 'Текст готов' });
    expectErr(same, 'PROJECT_NOTHING_CHANGED');
    stand.expectNothingWritten();
  });
});

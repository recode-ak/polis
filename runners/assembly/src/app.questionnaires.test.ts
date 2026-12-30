import { Database } from 'bun:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type Caller,
  type Identified,
  SystemCaller,
  Trace,
  UserCaller,
} from 'dmg-core';
import { FeedEndpoint, MemoryFeed } from 'dmg-core/app';
import {
  AwaitingBus,
  expectErr,
  expectOk,
  MemoryLogger,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { App } from './app';

// Анкеты в приложении целиком: своя база, вести из неё, журнал без слов.
// Каждый шаг — новое приложение, как новый процесс.

const dir = useTempDir('app-questionnaires-');
const [LEADER, VERA, MARK] = [
  testUuid('nurbolat'),
  testUuid('vera'),
  testUuid('mark'),
];
const SCHOOL = 'open-school';
const ROUND = testUuid('round');
const [BY_LEADER, BY_VERA] = [testUuid('by-leader'), testUuid('by-vera')];
const people = [LEADER, VERA, MARK].map((uuid, at) =>
  person({ uuid, name: `Человек ${at}`, telegramId: 1001 + at }),
);
const as = (uuid: string) => new UserCaller<Identified>({ uuid });
const alone = new SystemCaller<Identified>({
  ...{ module: 'groups', kind: 'job', name: 'sync' },
});

let feed: MemoryFeed;
let bus: ReturnType<typeof Bun.serve>;
const serve = (port = 0) => {
  const { handle } = new FeedEndpoint({ feed, logger: new MemoryLogger() });
  return Bun.serve({ hostname: '127.0.0.1', port, fetch: handle });
};
beforeEach(() => {
  feed = new MemoryFeed({ clock: Date.now });
  bus = serve();
});
afterEach(() => bus.stop(true));

const open = (hasFeed = true) =>
  new App(
    {
      ...{ mode: 'test', dataDir: dir().path, users: { people } },
      ...(hasFeed && { feedUrl: `http://127.0.0.1:${bus.port}` }),
    },
    { bus: new AwaitingBus(), logger: new MemoryLogger() },
  );
const send = (path: string, input: object, by: Caller<Identified>) => {
  const [module = '', uc = ''] = path.split('.');
  const channel = { name: SCHOOL };
  const trace = Trace.fromRequest({ requestId: crypto.randomUUID(), channel });
  return open().dispatchByName(module, { uc, input }, by, trace);
};
const act = async (path: string, input: object, by: Caller<Identified>) =>
  expectOk(await send(path, input, by));

const question = {
  ...{ code: 'steps', text: 'Держит слово?', kind: 'choice' },
  options: [
    { code: 'secret-yes', label: 'Да' },
    { code: 'secret-no', label: 'Нет' },
  ],
};
const said = { askedId: BY_VERA, part: 'people', personId: MARK };
const WORDS = 'Марк-ни-разу-не-пришёл';

/** Полис школы и круг: Вера — о Марке, руководитель — о неделе и `extra`. */
async function opened(
  more: object = {},
  extra: readonly object[] = [],
): Promise<string> {
  const about = { name: 'Школа', leaderId: LEADER, basis: 'так решили' };
  const own = { ...about, ownerApp: SCHOOL };
  const made = await act('polis.registerPolis', own, as(LEADER));
  const { polisId } = made as { polisId: string };
  const words = { code: 'case', text: 'Что было?', kind: 'words' };
  await act(
    'questionnaires.openRound',
    {
      ...{ roundId: ROUND, polisId, refs: {} },
      occasion: { kind: 'week', key: 'w1', label: 'Первая неделя' },
      sheets: [
        {
          code: 'mentor',
          parts: [
            { code: 'people', about: 'people', questions: [question, words] },
          ],
        },
        {
          code: 'leader',
          parts: [
            { code: 'week', about: 'occasion', questions: [words] },
            ...extra,
          ],
        },
      ],
      asked: [
        {
          ...{ askedId: BY_VERA, personId: VERA, sheet: 'mentor' },
          people: {
            people: [{ personId: MARK, as: { code: 'one', label: 'студент' } }],
          },
          task: { kind: 'round.mentor', text: 'О студентах', refs: {} },
        },
        {
          ...{ askedId: BY_LEADER, personId: LEADER, sheet: 'leader' },
          task: { kind: 'round.leader', text: 'О неделе', refs: {} },
          ...more,
        },
      ],
    },
    alone,
  );
  return polisId;
}
const finish = async () => {
  const uc = 'questionnaires.finishAnswer';
  await act(uc, { askedId: BY_VERA }, as(VERA));
  await act(uc, { askedId: BY_LEADER }, as(LEADER));
};

/** Файлы каталога данных со словами внутри. */
const filesWith = (text: string) =>
  readdirSync(dir().path, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map(({ parentPath, name }) => join(parentPath, name))
    .filter((path) => readFileSync(path).includes(text))
    .map((path) => path.slice(dir().path.length + 1));
/** Строки журнала операций об этих операциях. */
const logged = (...operations: string[]) =>
  readdirSync(join(dir().path, 'oplog'), { recursive: true })
    .map((name) => join(dir().path, 'oplog', String(name)))
    .filter((path) => path.endsWith('.jsonl'))
    .flatMap((path) => readFileSync(path, 'utf8').trim().split('\n'))
    .filter((line) => operations.some((name) => line.includes(name)));

type Notice = { readonly name: string; readonly payload: object };
const heard = async () => {
  const page = await feed.from('polis').read(SCHOOL, null);
  if (page.kind === 'lost') throw new Error('журнал потерян');
  return page.events.map(({ envelope }) => envelope as Notice);
};
const waitFor = async (name: string) => {
  for (let tries = 0; tries < 200; tries += 1) {
    const all = await heard().catch(() => []);
    if (all.some((each) => each.name === name)) return all;
    await Bun.sleep(50);
  }
  throw new Error(`не услышано: ${name}`);
};
const CLOSED = 'questionnaires.round.closed';

describe('App: анкеты', () => {
  it('база — при запуске, до первого круга, с адресом шины и без него', async () => {
    const file = dir().file('questionnaires.db');
    const app = open(false);
    expect(existsSync(file)).toBe(false);
    await app.openData();
    expect(existsSync(file)).toBe(true);
    // Повторный запуск её не трогает.
    await opened();
    await open(false).openData();
    const db = new Database(file, { readonly: true });
    expect(db.query('SELECT uuid FROM round').all()).toEqual([{ uuid: ROUND }]);
    db.close();
  });

  it('чьи слова записывают — только в базе: ни в журнале, ни в прошлом', async () => {
    const [name, refused] = ['Гульнара-со-слов', 'Асель-со-слов'];
    await opened({ wordsOf: { name, personId: MARK } });
    const mine = { askedId: BY_LEADER };
    const row = await act('questionnaires.getMyAnswer', mine, as(LEADER));
    expect(JSON.stringify(row)).toContain(name);
    await act('questionnaires.listRoundProgress', {}, alone);
    await finish();
    const round = { roundId: ROUND };
    const read = await act('questionnaires.getRound', round, as(VERA));
    expect(JSON.stringify(read)).toContain(name);
    await act('questionnaires.listRounds', { app: SCHOOL }, as(VERA));
    expect(filesWith(name)).toEqual(['questionnaires.db']);
    const rows = logged(
      ...['openRound', 'getMyAnswer', 'listRoundProgress', 'listRounds'],
    );
    expect(rows.length).toBeGreaterThan(4);
    expect(rows.filter((line) => line.includes(MARK))).toEqual([]);
  });

  it('и отказ открыть круг чужого имени не оставляет нигде', async () => {
    const name = 'Асель-со-слов';
    const wrong = { wordsOf: { name }, sheet: 'нет такого' };
    await expect(opened(wrong)).rejects.toThrow();
    expect(logged('openRound')).not.toEqual([]);
    expect(filesWith(name)).toEqual([]);
  });

  it('слова, выбор и о ком — только в базе: ни в журнале, ни в прошлом, ни в вестях', async () => {
    await opened();
    const save = 'questionnaires.saveAnswer';
    const [words, choice] = [
      { ...said, question: 'case', said: { words: WORDS } },
      { ...said, question: 'steps', said: { options: ['secret-yes'] } },
    ];
    await act(save, words, as(VERA));
    await act(save, choice, as(VERA));
    // Отказы со словами: не та форма, нет варианта, длинно, чужая строка.
    const wrong = { ...said, question: 'steps', said: { words: WORDS } };
    expectErr(await send(save, wrong, as(VERA)), 'ANSWER_DOES_NOT_FIT');
    const none = { ...choice, said: { options: [WORDS] } };
    expectErr(await send(save, none, as(VERA)), 'ANSWER_NO_SUCH_OPTION');
    const long = { ...words, said: { words: WORDS.repeat(400) } };
    expectErr(await send(save, long, as(VERA)), 'INPUT_VALIDATION');
    const alien = testUuid('alien');
    const off = { ...words, personId: alien };
    expectErr(await send(save, off, as(VERA)), 'ANSWER_OFF_PATH');
    expectErr(await send(save, words, as(LEADER)), 'ANSWER_NOT_ASKED');
    const mine = { askedId: BY_VERA };
    await act('questionnaires.getMyAnswer', mine, as(VERA));
    await finish();
    const read = await act(
      'questionnaires.getRound',
      { roundId: ROUND },
      as(VERA),
    );
    expect(JSON.stringify(read)).toContain(WORDS);
    // О ком спрашивают, журнал знает: это вопрос читающего, а не ответ.
    const about = { personIds: [MARK] };
    const list = 'questionnaires.listPersonAnswers';
    const listed = await act(list, about, as(LEADER));
    expect(JSON.stringify(listed)).toContain(WORDS);

    expect(filesWith(WORDS)).toEqual(['questionnaires.db']);
    expect(filesWith(alien)).toEqual([]);
    // О ком спросили, знает только база: в журнале имён отмеченных нет.
    const rows = logged(
      ...['openRound', 'saveAnswer', 'getMyAnswer', 'finish', 'getRound'],
    );
    expect(rows.length).toBeGreaterThan(8);
    const byMark = rows.filter((line) => line.includes(MARK));
    expect(byMark).toEqual([]);
    // Коды вариантов законно лежат в листе круга, выбранный — нигде.
    const answers = logged(
      ...['saveAnswer', 'getMyAnswer', 'finishAnswer', 'listPersonAnswers'],
    );
    expect(answers.filter((line) => /secret-/.test(line))).toEqual([]);
  });

  it('отмеченные, уточнения и пропуски — тоже только в базе, и в отказах', async () => {
    const thanks = {
      ...{ code: 'thanks', about: 'people', pick: true },
      questions: [
        { ...question, required: true },
        {
          ...{ ...question, code: 'more' },
          options: [{ code: 'secret-yes', label: 'Да', clarify: true }],
        },
      ],
    };
    const people = {
      thanks: [{ personId: MARK, as: { code: 'one', label: 'соученик' } }],
    };
    await opened({ people }, [thanks]);
    const place = { askedId: BY_LEADER, part: 'thanks' };
    const save = 'questionnaires.saveAnswer';
    const mark = 'questionnaires.markPeople';
    const finishing = 'questionnaires.finishAnswer';
    const mine = { askedId: BY_LEADER };
    // Добавлять нельзя: отказ называет человека — ему, а не журналу.
    const alien = testUuid('alien');
    const extra = { ...place, personIds: [alien] };
    const refused = await send(mark, extra, as(LEADER));
    expect(expectErr(refused, 'ANSWER_CANNOT_ADD').payload).toEqual({
      personId: alien,
    });
    const marked = { ...place, personIds: [MARK] };
    expect(await act(mark, marked, as(LEADER))).toMatchObject({
      picked: { thanks: [MARK] },
    });
    const about = { ...place, personId: MARK };
    const lack = await send(finishing, mine, as(LEADER));
    expect(expectErr(lack, 'ANSWER_NOT_WHOLE').payload).toEqual({
      ...{ part: 'thanks', personId: MARK, question: 'steps' },
    });
    const said = { options: ['secret-yes'] };
    const skip = { ...about, question: 'steps', said: { skipped: true } };
    expectErr(await send(save, skip, as(LEADER)), 'ANSWER_REQUIRED');
    await act(save, { ...about, question: 'steps', said }, as(LEADER));
    const clarify = { 'secret-yes': WORDS };
    const more = { ...about, question: 'more', said: { ...said, clarify } };
    await act(save, more, as(LEADER));
    await finish();

    expect(filesWith(WORDS)).toEqual(['questionnaires.db']);
    expect(filesWith(alien)).toEqual([]);
    const rows = logged('markPeople', 'saveAnswer', 'finishAnswer');
    expect(rows.length).toBeGreaterThan(6);
    expect(rows.filter((line) => line.includes(MARK))).toEqual([]);
    expect(rows.filter((line) => /secret-|skipped/.test(line))).toEqual([]);
  });

  it('исправленное, стёртое и свои слова — тоже только в базе', async () => {
    await opened();
    const uc = (name: string) => `questionnaires.${name}`;
    const place = { ...said, question: 'case' };
    const wordsOf = (words: string) => ({ ...place, said: { words } });
    await act(uc('saveAnswer'), wordsOf('Слово-первое'), as(VERA));
    await finish();
    const [revise, say] = [uc('reviseAnswer'), uc('sayOwnWord')];
    await act(revise, wordsOf('Слово-второе'), as(VERA));
    const wrong = { ...wordsOf('Слово-лишнее'), question: 'steps' };
    expectErr(await send(revise, wrong, as(VERA)), 'ANSWER_DOES_NOT_FIT');
    const mine = (text: string) => ({ roundId: ROUND, text });
    await act(say, mine('Моё-первое'), as(MARK));
    await act(say, mine('Моё-второе'), as(MARK));
    const nobody = await send(say, mine('Моё-лишнее'), as(LEADER));
    expectErr(nobody, 'ROUND_NOTHING_ABOUT_YOU');
    await act(uc('eraseAnswer'), { askedId: BY_VERA }, as(VERA));
    await act(uc('eraseOwnWord'), { roundId: ROUND }, as(MARK));

    const read = await act(uc('getRound'), { roundId: ROUND }, as(LEADER));
    const about = { personIds: [MARK] };
    await act(uc('listPersonAnswers'), about, as(LEADER));
    const kept = ['Слово-первое', 'Слово-второе', 'Моё-первое', 'Моё-второе'];
    for (const text of kept) {
      expect(JSON.stringify(read)).toContain(text);
      expect(filesWith(text)).toEqual(['questionnaires.db']);
    }
    for (const text of ['Слово-лишнее', 'Моё-лишнее']) {
      expect(filesWith(text)).toEqual([]);
    }
    // О ком ответ и кто сказал о человеке, журнал не знает.
    const answers = logged('reviseAnswer', 'eraseAnswer');
    expect(answers.length).toBeGreaterThan(2);
    expect(answers.filter((line) => line.includes(MARK))).toEqual([]);
    const own = logged('sayOwnWord', 'eraseOwnWord');
    expect(own.length).toBeGreaterThan(3);
    expect(own.filter((line) => line.includes(VERA))).toEqual([]);
  });

  it('добавленного знает и журнал: о нём спросили сервис людей', async () => {
    const thanks = {
      ...{ code: 'thanks', about: 'people', pick: true },
      ...{ canAdd: { as: { code: 'other', label: 'другой' } } },
      questions: [question],
    };
    await opened({}, [thanks]);
    const place = { askedId: BY_LEADER, part: 'thanks' };
    const mark = 'questionnaires.markPeople';
    const lost = testUuid('lost');
    const unknown = { ...place, personIds: [lost] };
    const res = await send(mark, unknown, as(LEADER));
    expect(expectErr(res, 'ANSWER_PERSON_UNKNOWN').payload).toEqual({
      personId: lost,
    });
    await act(mark, { ...place, personIds: [MARK] }, as(LEADER));
    const operations = (text: string) =>
      logged(text).map((line) => JSON.parse(line).op);
    // Договор `open-users` вход не прячет: других строк о нём быть не должно.
    expect(operations(MARK)).toEqual(['getUsersByIds']);
    expect(operations(lost)).toEqual(['getUsersByIds']);
  });

  it('весть — из своей базы, одна; прежние не потеряны и не удвоены; в прошлом её нет', async () => {
    const polisId = await opened();
    await finish();
    const stop = open().startSending();
    try {
      await waitFor(CLOSED);
      await Bun.sleep(300);
      const all = await heard();
      expect(all.map(({ name }) => name).sort()).toEqual([
        ...['projects.task.opened', 'projects.task.opened'],
        ...['projects.task.settled', 'projects.task.settled'],
        CLOSED,
      ]);
      expect(all.find(({ name }) => name === CLOSED)?.payload).toEqual({
        ...{ app: SCHOOL, roundId: ROUND, polisId },
      });
    } finally {
      await stop?.();
    }
    expect(filesWith(CLOSED)).not.toContain('events.json');
    expect(filesWith(CLOSED)).not.toContain('outgoing.db');
  });

  it('шина лежала — весть дошла потом, по разу', async () => {
    const { port } = bus;
    await bus.stop(true);
    await opened();
    await finish();
    bus = serve(port);
    const stop = open().startSending();
    try {
      await waitFor(CLOSED);
      await Bun.sleep(300);
      const all = await heard();
      expect(all.filter(({ name }) => name === CLOSED)).toHaveLength(1);
      expect(all).toHaveLength(5);
    } finally {
      await stop?.();
    }
  });
});

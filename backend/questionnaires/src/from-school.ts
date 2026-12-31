/**
 * Разовый перенос прежних отзывов и анкет школы; после релиза файл удаляется.
 *
 *   bun backend/questionnaires/src/from-school.ts <каталог данных> <файл>
 *   bun backend/questionnaires/src/from-school.ts <каталог данных> --undo
 *
 * Каждый круг проходит свой путь заново теми же методами домена, что и
 * операции, но прежними мигами; вести о нём не записываются. Негодный круг
 * останавливает всё до записи. Записанный пропускается и сверяется: `differs`.
 * Отмена удаляет перенесённое, пока его не тронул никто.
 */
import { Database } from 'bun:sqlite';
import { join } from 'node:path';
import {
  AnswerAr,
  AnswerArDef,
  isAt,
  OpenRoundUcDef,
  type Place,
  RoundAr,
  RoundArDef,
  SaveAnswerUcDef,
} from '@polis/domain/questionnaires';
import { Aggregate, type Result } from 'dmg-core';
import { systemClock } from 'dmg-core/app';
import type { SqliteStore } from 'dmg-core/app/sqlite';
import * as v from 'valibot';
import { AnswerSqliteRepo } from './infra/answer.sqlite-repo';
import { questionnairesStore } from './infra/questionnaires.store';
import { RoundSqliteRepo } from './infra/round.sqlite-repo';

const Rounds = RoundArDef.state.entries;
const Answers = AnswerArDef.state.entries;

/** Сказанное вместе с днём; остальное разбирает вход `saveAnswer`. */
const SaidOld = v.looseObject({ at: Rounds.openedAt });
const AnswerOld = v.strictObject({
  askedId: Answers.uuid,
  picked: v.optional(Answers.picked, {}),
  said: v.array(SaidOld),
  finishedAt: v.optional(Rounds.openedAt),
});
/** Чего нет во входе `openRound`; остальное разбирает он сам. */
const RoundOld = v.looseObject({
  app: Rounds.app,
  openedAt: Rounds.openedAt,
  closed: Rounds.closed,
  asked: v.array(
    v.looseObject({
      askedId: Answers.uuid,
      task: v.optional(v.strictObject({ kind: v.string(), key: v.string() })),
    }),
  ),
  answers: v.array(AnswerOld),
});
type RoundOld = v.InferOutput<typeof RoundOld>;
type AnswerOld = v.InferOutput<typeof AnswerOld>;

/** Круг не перенести. В тексте — только место: слова людей не печатаются. */
class Unfit extends Error {}

const parse = <S extends v.GenericSchema>(
  schema: S,
  raw: unknown,
): v.InferOutput<S> => {
  const parsed = v.safeParse(schema, raw);
  if (parsed.success) return parsed.output;
  const [{ type, path }] = parsed.issues;
  const where = path?.map(({ key }) => String(key)).join('.');
  throw new Unfit(`не по схеме: ${where || 'сама запись'} (${type})`);
};

/** Основа новой записи с нулевой версией: ядро даёт её только наследнику. */
abstract class Fresh extends Aggregate<typeof RoundArDef> {
  static base(uuid: string, at: number) {
    return Fresh.newState(uuid, at);
  }
}

/** Создание круга и ответа не отказывает: их отказы — тип `never`. */
const made = <T>(result: Result<T, never>): T => {
  if (result.ok) return result.value;
  throw new Error('Создание отказало');
};

type Moved = { readonly round: RoundAr; readonly answers: AnswerAr[] };
export type MoveReport = {
  readonly moved: number;
  readonly skipped: number;
  /** Id кругов, записанных не так, как в файле. */
  readonly differs: string[];
  readonly numbers: string[];
};
export type UndoReport = {
  readonly removed: number;
  /** Id тронутых кругов: есть хоть один — не удалено ничего. */
  readonly touched: string[];
};

class ImportedRounds extends RoundSqliteRepo {
  all(): Promise<RoundAr[]> {
    return this.found("WHERE json_extract(state, '$.imported')");
  }
}

export class FromSchool {
  private readonly rounds: ImportedRounds;
  private readonly answers: AnswerSqliteRepo;

  constructor(
    private readonly store: SqliteStore,
    private readonly now: number,
  ) {
    this.rounds = new ImportedRounds(store);
    this.answers = new AnswerSqliteRepo(store);
  }

  async move(file: unknown, polisIds: readonly string[]): Promise<MoveReport> {
    const { rounds } = parse(
      v.strictObject({ rounds: v.array(v.unknown()) }),
      file,
    );
    const moved = this.readAll(rounds, polisIds);
    const fresh: Moved[] = [];
    const differs: string[] = [];
    for (const each of moved) {
      const known = await this.rounds.findById(each.round.uuid);
      if (!known) fresh.push(each);
      else if (!(await this.isSame(each, known))) differs.push(known.uuid);
    }
    const writes = fresh.flatMap(({ round, answers }) => [
      this.rounds.writeOf(round),
      ...answers.map((answer) => this.answers.writeOf(answer)),
    ]);
    await this.store.commit(writes, []);
    const skipped = moved.length - fresh.length;
    const numbers = await this.numbers();
    return { moved: fresh.length, skipped, differs, numbers };
  }

  /** Нулевую версию поднимает любая операция, у начатого позже ответа она — 1. */
  async undo(): Promise<UndoReport> {
    const rounds = await this.rounds.all();
    const touched: string[] = [];
    for (const round of rounds) {
      const all = [round, ...(await this.answers.findByRound(round.uuid))];
      if (all.some(({ version }) => version > 0)) touched.push(round.uuid);
    }
    if (touched.length > 0) return { removed: 0, touched };
    const ids = JSON.stringify(rounds.map(({ uuid }) => uuid));
    const remove = (db: Database) => {
      const listed = 'IN (SELECT value FROM json_each(?))';
      for (const table of ['answer', 'asked', 'about']) {
        db.query(`DELETE FROM "${table}" WHERE round ${listed}`).run(ids);
      }
      db.query(`DELETE FROM "round" WHERE uuid ${listed}`).run(ids);
    };
    if (rounds.length > 0) await this.store.commit([remove], []);
    return { removed: rounds.length, touched };
  }

  /** Негодные называет все сразу. */
  private readAll(raws: unknown[], polisIds: readonly string[]): Moved[] {
    const unfit: string[] = [];
    const moved = raws.flatMap((raw, at) => {
      try {
        const old = this.read(raw);
        if (polisIds.includes(old.round.polisId)) return [old];
        throw new Unfit('такого полиса нет');
      } catch (error) {
        if (!(error instanceof Unfit)) throw error;
        const id = v.safeParse(v.object({ roundId: v.string() }), raw);
        const name = id.success ? id.output.roundId : `№ ${at + 1} в файле`;
        unfit.push(`${name}: ${error.message}`);
        return [];
      }
    });
    if (unfit.length === 0) return moved;
    throw new Error(`Не записано ничего.\n${unfit.join('\n')}`);
  }

  private read(raw: unknown): Moved {
    const { app, openedAt, closed, answers, asked, ...rest } = parse(
      RoundOld,
      raw,
    );
    const opened = parse(OpenRoundUcDef.input, {
      ...rest,
      asked: asked.map(({ task, ...each }) => {
        this.checkTask({ task, askedId: each.askedId }, closed);
        const kind = task?.kind ?? 'imported';
        return {
          ...each,
          task: { kind, text: 'Перенесено из приложения', refs: {} },
        };
      }),
    });
    const { roundId, expiresAt, ...round } = opened;
    if (!closed && expiresAt !== undefined)
      throw new Unfit('открыт и со сроком');
    const end = closed?.at ?? this.now;
    if (openedAt > end) throw new Unfit('кончился раньше, чем открылся');
    const created = made(
      RoundAr.create(
        { ...round, uuid: roundId, app, expiresAt: undefined },
        openedAt,
      ),
    );
    const said = answers.flatMap((answer) =>
      this.say(created, answer, { openedAt, end }),
    );
    const { asked: lines, ...state } = created.view();
    const imported = RoundAr.restore({
      ...state,
      ...Fresh.base(roundId, this.now),
      ...{ expiresAt, closed, imported: true },
      asked: lines.map((line) => ({
        ...line,
        taskState: closed || line.finished ? 'closed' : 'open',
      })),
    });
    return { round: imported, answers: said };
  }

  /** Прежняя задача идёт с открытым кругом: «Готово» закроет её по `askedId`. */
  private checkTask(
    { task, askedId }: Pick<RoundOld['asked'][number], 'task' | 'askedId'>,
    closed: RoundOld['closed'],
  ): void {
    if (closed ? task : task?.key !== askedId)
      throw new Unfit(`${askedId}: задача не та или не к месту`);
  }

  /** Весь ответ одного спрошенного; не сказано ничего — записи нет. */
  private say(
    round: RoundAr,
    { askedId, picked, said, finishedAt }: AnswerOld,
    { openedAt, end }: { readonly openedAt: number; readonly end: number },
  ): AnswerAr[] {
    const row = round.askedAt(askedId);
    if (!row) throw new Unfit(`${askedId}: такого не спрашивали`);
    const questions = { sheet: row.sheet, people: row.asked.people };
    const until = finishedAt ?? end;
    const days = said.map(({ at }) => at);
    if (until > end || days.some((at) => at < openedAt || at > until))
      throw new Unfit(`${askedId}: дни не по порядку`);
    const lastSavedAt = Math.max(...days, 0) || (finishedAt ?? openedAt);
    const placed: (Place & { readonly at: number })[] = [];
    const dayOf = (place: Place) => {
      const at = placed.find((each) => isAt(each, place))?.at;
      return at !== finishedAt && { at };
    };
    const answer = made(
      AnswerAr.create({ askedId, roundId: round.uuid }, lastSavedAt),
    );
    for (const [part, personIds] of Object.entries(picked)) {
      const marked = answer.mark(questions, { part, personIds }, lastSavedAt);
      if (!marked.ok) throw new Unfit(`${askedId}: отмечены не те, ${part}`);
    }
    for (const { at, ...each } of said) {
      const input = parse(SaveAnswerUcDef.input, { ...each, askedId });
      const { askedId: _, said: words, ...place } = input;
      placed.push({ ...place, at });
      const told = answer.say(questions, { place, said: words }, at);
      if (!told.ok)
        throw new Unfit(`${askedId}: ${place.question} — ${told.error.code}`);
    }
    if (answer.said.length !== said.length)
      throw new Unfit(`${askedId}: сказанное не сохранилось целиком`);
    if (finishedAt !== undefined) round.finish(askedId, answer, finishedAt);
    if (answer.version === 0) return [];
    const { said: kept, ...state } = answer.view();
    return [
      AnswerAr.restore({
        ...state,
        ...{ ...Fresh.base(askedId, this.now), lastSavedAt },
        said: kept.map((each) => ({ ...each, ...dayOf(each) })),
      }),
    ];
  }

  private async isSame({ round, answers }: Moved, known: RoundAr) {
    const found = await this.answers.findByRound(known.uuid);
    const plain = (all: readonly (RoundAr | AnswerAr)[]) =>
      all
        .map((each) => ({ ...each.view(), createdAt: 0, updatedAt: 0 }))
        .sort((a, b) => a.uuid.localeCompare(b.uuid));
    return (
      Bun.deepEquals(plain([round]), plain([known])) &&
      Bun.deepEquals(plain(answers), plain(found))
    );
  }

  /** По записанному, а не по файлу; строки — как в отчёте школы. */
  private async numbers(): Promise<string[]> {
    const all = await Promise.all(
      (await this.rounds.all()).map(async (round) => ({
        ...{ round, closed: round.ended(this.now) },
        isWindow: round.details(this.now).refs?.streamId !== undefined,
        said: (await this.answers.findByRound(round.uuid)).map((answer) => ({
          ...{ answer, count: answer.said.length },
        })),
      })),
    );
    const windows = all.filter(({ isWindow }) => isWindow);
    const wishes = all.filter(({ isWindow }) => !isWindow);
    const ended = (list: typeof all, by?: string) =>
      list.filter(({ closed }) => closed?.by === by).length;
    const told = (list: typeof all) =>
      list
        .flatMap(({ said }) => said)
        .reduce((sum, { count }) => sum + count, 0);
    const empty = windows.filter((each) => told([each]) === 0).length;
    const asked = all.flatMap(({ round }) => round.asked);
    const done = asked.filter(({ finished }) => finished);
    const drafts = all.flatMap(({ round, said }) =>
      said.filter(({ answer }) => !round.askedAt(answer.uuid)?.asked.finished),
    );
    const authors = new Set(done.map(({ personId }) => personId));
    const days = all.flatMap(({ round, closed }) => [
      ...[round.openedAt, closed?.at ?? round.openedAt],
    ]);
    const day = (at: number) => new Date(at).toISOString().slice(0, 10);
    return [
      `Кругов: ${all.length}`,
      `Окон: ${windows.length} — написали все: ${ended(windows, 'all')}, вышел срок: ${ended(windows, 'expired')}; пустых: ${empty}`,
      `Отзывов: ${told(windows)}`,
      `Анкет: ${wishes.length} — законченных: ${ended(wishes, 'all')}, прерванных: ${ended(wishes, 'app')}, идущих: ${ended(wishes)}`,
      `Ответов в анкетах: ${told(wishes)}`,
      `Спрошенных: ${asked.length} — закончили: ${done.length}, черновиков: ${drafts.length}; авторов: ${authors.size}`,
      `Персональных: ${all.filter(({ round }) => round.details(this.now).personal).length}`,
      ...(days.length > 0
        ? [`Дни: с ${day(Math.min(...days))} по ${day(Math.max(...days))}`]
        : []),
    ];
  }
}

/**
 * Дело под замком каталога: polis и его задания в это время ждут. Замок — тот
 * же файл и та же блокировка, что у `DataLock`.
 */
async function locked<T>(
  dataDir: string,
  work: (school: FromSchool) => Promise<T>,
): Promise<T> {
  const lock = new Database(join(dataDir, '.lock'), { create: true });
  try {
    lock.run('PRAGMA busy_timeout = 10000');
    lock.run('BEGIN EXCLUSIVE');
    const path = join(dataDir, 'questionnaires.db');
    const store = questionnairesStore({ path, clock: systemClock });
    return await work(new FromSchool(store, systemClock()));
  } finally {
    lock.close();
  }
}

export async function moveRounds(
  dataDir: string,
  file: string,
): Promise<MoveReport> {
  const raw: unknown = await Bun.file(file).json();
  const polises = parse(
    v.array(v.object({ uuid: v.string() })),
    await Bun.file(join(dataDir, 'polis.polis.json')).json(),
  );
  const polisIds = polises.map(({ uuid }) => uuid);
  return locked(dataDir, (school) => school.move(raw, polisIds));
}

export const undoMove = (dataDir: string): Promise<UndoReport> =>
  locked(dataDir, (school) => school.undo());

const told = (label: string, ids: readonly string[]) => [
  `${label}: ${ids.length}`,
  ...ids.map((id) => `  ${id}`),
];

async function main([dataDir, file, ...rest]: readonly string[]) {
  if (!dataDir || !file || rest.length > 0)
    throw new Error('Нужны: <каталог данных> и <файл> или --undo');
  if (file === '--undo') {
    const { removed, touched } = await undoMove(dataDir);
    const lines = [`removed: ${removed}`, ...told('touched', touched)];
    return { lines, bad: touched };
  }
  const { moved, skipped, differs, numbers } = await moveRounds(dataDir, file);
  const lines = [`moved: ${moved}`, `skipped: ${skipped}`];
  return {
    ...{ lines: [...lines, ...told('differs', differs), '', ...numbers] },
    bad: differs,
  };
}

if (import.meta.main) {
  try {
    const { lines, bad } = await main(process.argv.slice(2));
    console.log(lines.join('\n'));
    if (bad.length > 0) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Не вышло');
    process.exitCode = 1;
  }
}

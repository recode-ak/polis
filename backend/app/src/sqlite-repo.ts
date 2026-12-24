import { Database, type SQLQueryBindings } from 'bun:sqlite';
import { existsSync } from 'node:fs';
import type { Aggregate, AnyAggregateDef, StateOf } from 'dmg-core';
import {
  type StoredRecord,
  VersionConflict,
  VersionedRepository,
} from 'dmg-core/app';
import * as v from 'valibot';

/** Сколько ждать соседний процесс, мс: по умолчанию SQLite не ждёт вовсе. */
const PATIENCE = 5_000;

/** Путь базы, которая живёт в памяти процесса: файла у неё нет. */
const MEMORY = ':memory:';

/** Значения столбцов, по которым ищут, — в порядке таблицы. */
export type SqliteColumns = Readonly<Record<string, SQLQueryBindings>>;

type Row = { readonly uuid: string; readonly state: Uint8Array<ArrayBuffer> };

/**
 * Агрегаты в SQLite (D-PL-30): состояние — сжатый JSON в столбце `state`,
 * рядом `uuid`, `version` и столбцы, по которым ищут. Версию сверяет сам
 * запрос записи, поэтому замок каталога хранилищу не нужен: у второго
 * процесса — `VersionConflict`. Журнал — обычный, не WAL: в WAL стёртое жило
 * бы до контрольной точки. Таблица зовётся по имени агрегата.
 */
export abstract class SqliteRepo<
  D extends AnyAggregateDef,
  A extends Aggregate<D>,
> extends VersionedRepository<A> {
  private db: Database | undefined;

  /** `schema` — таблица агрегата и всё, что лежит рядом с ней. */
  protected constructor(
    readonly aggregate: D,
    private readonly filePath: string,
    private readonly schema: string,
    private readonly restore: (state: StateOf<D>) => A,
  ) {
    super();
  }

  async findById(uuid: string): Promise<A | undefined> {
    return this.found('WHERE uuid = ?', uuid)[0];
  }

  /**
   * Все записи по одной проходят распаковку и схему; ответ — сколько их. Так
   * выкатка узнаёт, читает ли эта версия лежащее, не держа его в памяти.
   * Базы нет — 0, и она не появляется.
   */
  async checkRecords(): Promise<number> {
    if (this.absent()) return 0;
    const rows = this.open()
      .query<Row, []>(`SELECT uuid, state FROM ${this.aggregate.name}`)
      .iterate();
    let checked = 0;
    for (const row of rows) {
      this.restored(row);
      checked++;
    }
    return checked;
  }

  /** Столбцы записи, кроме `uuid`, `version` и `state`. */
  protected abstract columns(ar: A): SqliteColumns;

  /** Что пишется вместе с агрегатом, одним действием. */
  protected writeBeside(_db: Database, _ar: A): void {}

  protected async stored(uuid: string): Promise<StoredRecord | undefined> {
    const row = this.open()
      .query<{ version: number }, [string]>(
        `SELECT version FROM ${this.aggregate.name} WHERE uuid = ?`,
      )
      .get(uuid);
    return row ?? undefined;
  }

  protected async write(ar: A): Promise<void> {
    const db = this.open();
    db.transaction(() => {
      if (this.put(db, ar) === 0) {
        throw new VersionConflict(this.aggregate, ar.uuid);
      }
      this.writeBeside(db, ar);
    }).immediate();
  }

  /** Агрегаты по условию; базы ещё нет — и их нет, заводить её незачем. */
  protected found(where: string, ...params: SQLQueryBindings[]): A[] {
    if (this.absent()) return [];
    return this.open()
      .query<Row, SQLQueryBindings[]>(
        `SELECT uuid, state FROM ${this.aggregate.name} ${where}`,
      )
      .all(...params)
      .map((row) => this.restored(row));
  }

  private absent(): boolean {
    return this.filePath !== MEMORY && !existsSync(this.filePath);
  }

  /** Сколько строк записано: ни одной — версия не та или место занято. */
  private put(db: Database, ar: A): number {
    const row: SqliteColumns = {
      ...this.columns(ar),
      version: ar.version,
      state: Bun.zstdCompressSync(JSON.stringify(ar.snapshot())),
    };
    const { name } = this.aggregate;
    const names = Object.keys(row);
    const values = Object.values(row);
    if (ar.storedVersion !== undefined) {
      const set = names.map((column) => `${column} = ?`).join(', ');
      return db
        .query(`UPDATE ${name} SET ${set} WHERE uuid = ? AND version = ?`)
        .run(...values, ar.uuid, ar.storedVersion).changes;
    }
    const places = names.map(() => '?').join(', ');
    return db
      .query(
        `INSERT OR IGNORE INTO ${name} (${names.join(', ')}, uuid) VALUES (${places}, ?)`,
      )
      .run(...values, ar.uuid).changes;
  }

  private open(): Database {
    if (this.db) return this.db;
    const db = new Database(this.filePath, { create: true });
    db.run(`PRAGMA busy_timeout = ${PATIENCE}`);
    db.run('PRAGMA secure_delete = ON');
    db.run(this.schema);
    this.db = db;
    return db;
  }

  /** Причину не прикладываем: в тексте разбора бывают слова записи. */
  private restored({ uuid, state }: Row): A {
    const { label, state: schema } = this.aggregate;
    const broken = (where: string) =>
      new Error(`${label} ${uuid} — не прочесть: ${where}`);
    let row: unknown;
    try {
      row = JSON.parse(Bun.zstdDecompressSync(state).toString());
    } catch {
      throw broken('запись повреждена');
    }
    const parsed = v.safeParse(schema, row);
    if (parsed.success) return this.restore(parsed.output as StateOf<D>);
    // Незнакомое поле само бывает словом: называем только поля схемы.
    const names =
      'entries' in schema ? Object.keys(schema.entries as object) : [];
    const wrong = parsed.issues.map((i) => String(i.path?.[0]?.key));
    const known = names.filter((name) => wrong.includes(name));
    throw broken(`не по схеме — ${known.join(', ') || 'незнакомое поле'}`);
  }
}

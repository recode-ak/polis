import { Database } from 'bun:sqlite';
import { describe, expect, it } from 'bun:test';
import { ReportAr } from '@polis/domain/reports';
import { VersionConflict } from 'dmg-core/app';
import { expectOk, testUuid, useTempDir } from 'dmg-core/testing';
import type { ReportRepo } from '../report/report.repo';
import { ReportRepoFake } from '../report/report.repo.fake';
import { ReportSqliteRepo } from './report.sqlite-repo';

const T0 = Date.UTC(2027, 0, 11);
const [POLIS, OTHER] = [testUuid('polis'), testUuid('other')];
const [GOAL, FAR] = [testUuid('goal'), testUuid('far')];
const dir = useTempDir('report-repo-');
const file = () => dir().file('reports.db');

const create = (
  name: string,
  more: Partial<Parameters<typeof ReportAr.create>[0]> = {},
  at = T0,
) => {
  const place = { uuid: testUuid(name), polisId: POLIS, day: '2027-01-10' };
  const input = { ...place, text: `отчёт ${name}`, ...more };
  return expectOk(ReportAr.create(input, { app: 'open-school' }, at));
};

describe('ReportSqliteRepo', () => {
  it('отчёт читается тем же; второй с тем же id — конфликт', async () => {
    const people = [{ personId: testUuid('vera'), text: 'Макет' }];
    const report = create('a', { goalId: GOAL, people });
    await new ReportSqliteRepo(file()).save(report);
    const repo = new ReportSqliteRepo(file());
    const stored = await repo.findById(report.uuid);
    expect(stored?.snapshot()).toEqual(report.snapshot());
    await expect(repo.save(create('a'))).rejects.toBeInstanceOf(
      VersionConflict,
    );
  });

  it('чей это труд — в своём столбце; у общего он пуст', async () => {
    const repo = new ReportSqliteRepo(file());
    const vera = testUuid('vera');
    await repo.save(create('общий'));
    await repo.save(create('a', { personId: vera }, T0 + 1));
    const db = new Database(file(), { readonly: true });
    const rows = db.query('SELECT person FROM report ORDER BY at').all();
    db.close();
    expect(rows).toEqual([{ person: null }, { person: vera }]);
  });

  it('стёртое из базы пропадает целиком, рядом ничего не остаётся', async () => {
    const repo = new ReportSqliteRepo(file());
    // Случайное не сжимается: занимает много страниц, и освободятся они все.
    const text = Buffer.from(
      crypto.getRandomValues(new Uint8Array(40_000)),
    ).toString('base64');
    const report = create('a', { text });
    await repo.save(report);
    const db = new Database(file(), { readonly: true });
    const { state } = db.query('SELECT state FROM report').get() as {
      state: Uint8Array;
    };
    db.close();
    const pieces = Array.from(
      { length: Math.floor(state.length / 64) },
      (_, i) => state.subarray(i * 64, i * 64 + 64),
    );
    expect(pieces.length).toBeGreaterThan(400);
    const left = async () => {
      const bytes = Buffer.from(await Bun.file(file()).bytes());
      return pieces.filter((piece) => bytes.includes(piece)).length;
    };
    expect(await left()).toBeGreaterThan(400);

    const read = await repo.findById(report.uuid);
    if (!read) throw new Error('отчёт записан');
    expectOk(read.erase(T0 + 1));
    await repo.save(read);

    expect([...new Bun.Glob('*').scanSync(dir().path)]).toEqual(['reports.db']);
    expect(await left()).toBe(0);
    expect((await repo.findById(report.uuid))?.snapshot().erasedAt).toBe(
      T0 + 1,
    );
  });

  it('в записи и слова, и след стёртых — не прочесть, отчёт назван', async () => {
    const repo = new ReportSqliteRepo(file());
    await repo.save(create('a'));
    await repo.save(create('b'));
    expect(await repo.checkRecords()).toBe(2);
    const row = { ...create('b').snapshot(), erasedAt: T0 };
    const db = new Database(file());
    db.query('UPDATE report SET state = ? WHERE uuid = ?').run(
      ...[Bun.zstdCompressSync(JSON.stringify(row)), row.uuid],
    );
    db.close();
    await expect(repo.checkRecords()).rejects.toThrow(
      `Отчёт ${testUuid('b')} — не прочесть`,
    );
  });

  it('базы ещё нет — отчётов нет, и чтение её не заводит', async () => {
    const repo = new ReportSqliteRepo(file());
    expect(await repo.findById(testUuid('a'))).toBeUndefined();
    expect(await repo.findByPolis(POLIS, '2027-01-01', '2027-01-31')).toEqual(
      [],
    );
    expect(await repo.checkRecords()).toBe(0);
    expect(await Bun.file(file()).exists()).toBe(false);
  });
});

describe.each([
  ['настоящий', () => new ReportSqliteRepo(file())],
  ['фейк', () => new ReportRepoFake()],
] as const)('ReportRepo, выборка: %s', (_name, make) => {
  it('по полису и по цели: дни включительно; по дню, затем по мигу записи', async () => {
    const repo: ReportRepo = make();
    const goal = { goalId: GOAL };
    for (const [name, day, at, more] of [
      ['поздний', '2027-01-12', 1, goal],
      ['вечер', '2027-01-10', 9, goal],
      ['утро', '2027-01-10', 5, {}],
      ['ранний', '2027-01-09', 20, goal],
      ['чужая цель', '2027-01-11', 7, { goalId: FAR }],
      ['чужой', '2027-01-10', 6, { polisId: OTHER }],
    ] as const) {
      await repo.save(create(name, { day, ...more }, T0 + at));
    }
    const names = (reports: readonly ReportAr[]) =>
      reports.map((report) => report.snapshot().words?.text.slice(6));
    const polis = async (from: string, to: string) =>
      names(await repo.findByPolis(POLIS, from, to));
    const byGoal = async (from: string, to: string) =>
      names(await repo.findByGoal(GOAL, from, to));

    expect(await polis('2027-01-09', '2027-01-12')).toEqual([
      ...['ранний', 'утро', 'вечер', 'чужая цель', 'поздний'],
    ]);
    expect(await polis('2027-01-10', '2027-01-10')).toEqual(['утро', 'вечер']);
    expect(await polis('2027-01-13', '2027-01-20')).toEqual([]);
    expect(await byGoal('2027-01-01', '2027-01-31')).toEqual([
      ...['ранний', 'вечер', 'поздний'],
    ]);
    expect(await byGoal('2027-01-10', '2027-01-11')).toEqual(['вечер']);
  });
});

import { expect, it } from 'bun:test';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { ok } from 'dmg-core';
import { expectErr, expectOk, useTempDir } from 'dmg-core/testing';
import { DataLock } from './data-lock';

// Действия над каталогом данных — по одному: держит блокировка ОС, поэтому
// чужой процесс и своё соседнее действие для замка одинаковы.

const dir = useTempDir('data-lock-');

/** Работа, которую заканчивает тест. */
function held() {
  const entered = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const work = async () => {
    entered.resolve();
    await finish.promise;
    return ok('первое');
  };
  return { work, entered: entered.promise, finish: finish.resolve };
}

it('второе ждёт, пока идёт первое, и отдаёт своё', async () => {
  const lock = new DataLock(dir().path);
  const log: string[] = [];
  const first = held();
  const one = lock.run(first.work).then((res) => {
    log.push('первое готово');
    return res;
  });
  await first.entered;
  const two = lock.run(async () => {
    log.push('второе начато');
    return ok('второе');
  });
  await Bun.sleep(60);

  expect(log).toEqual([]);
  first.finish();
  expect(expectOk(await one)).toBe('первое');
  expect(expectOk(await two)).toBe('второе');
  expect(log).toEqual(['первое готово', 'второе начато']);
});

it('занят дольше срока — DATA_BUSY, работа не звана; отпустили — можно', async () => {
  const first = held();
  const one = new DataLock(dir().path).run(first.work);
  await first.entered;
  const impatient = new DataLock(dir().path, 50);
  let called = 0;
  const work = async () => ok(++called);

  expectErr(await impatient.run(work), 'DATA_BUSY');
  expect(called).toBe(0);

  first.finish();
  await one;
  expectOk(await impatient.run(work));
});

it('работа упала — исключение её, замок свободен', async () => {
  const lock = new DataLock(dir().path, 0);
  const broken = lock.run(() => Promise.reject(new Error('диск')));

  await expect(broken).rejects.toThrow('диск');
  expectOk(await lock.run(async () => ok(1)));
});

it('каталога нет — создаёт, как и запись', async () => {
  const missing = dir().file('new', 'data');

  expectOk(await new DataLock(missing).run(async () => ok(1)));
  expect(existsSync(missing)).toBe(true);
});

it('замок не взять по другой причине — исключение с путём, а не ожидание', async () => {
  const [folder, garbage] = [dir().file('a'), dir().file('b')];
  mkdirSync(join(folder, '.lock'), { recursive: true });
  await Bun.write(join(garbage, '.lock'), 'не замок '.repeat(100));

  for (const path of [folder, garbage]) {
    const res = new DataLock(path).run(async () => ok(1));
    await expect(res).rejects.toThrow(`Каталог данных не занять: ${path}`);
  }
});

const HOLDER = `
  const { DataLock } = await import(${JSON.stringify(join(import.meta.dir, 'data-lock.ts'))});
  setInterval(() => Bun.gc(true), 5);
  await new DataLock(process.argv[1]).run(async () => {
    console.log('занял');
    await new Promise(() => {});
  });
`;

it('чужой процесс держит, пока жив: убит — свободен', async () => {
  const holder = Bun.spawn(['bun', '-e', HOLDER, dir().path], {
    stdout: 'pipe',
  });
  try {
    await holder.stdout.getReader().read();
    await Bun.sleep(50);
    const impatient = new DataLock(dir().path, 0);
    expectErr(await impatient.run(async () => ok(1)), 'DATA_BUSY');
  } finally {
    holder.kill('SIGKILL');
    await holder.exited;
  }
  expectOk(await new DataLock(dir().path, 0).run(async () => ok(1)));
}, 30_000);

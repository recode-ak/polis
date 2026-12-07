import { afterEach, describe, expect, it } from 'bun:test';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { debtReport } from './arch-debt';

const root = join(import.meta.dir, '..');
const temps: string[] = [];

/** Копия реестров долга polis и файл с текстом во временном корне */
async function project(file: string, text: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'arch-debt-'));
  temps.push(dir);
  await cp(join(root, 'conductor/debt'), join(dir, 'conductor/debt'), {
    recursive: true,
  });
  await mkdir(dirname(join(dir, file)), { recursive: true });
  await writeFile(join(dir, file), `${text}\n`);
  return dir;
}

afterEach(async () => {
  for (const dir of temps.splice(0)) await rm(dir, { recursive: true });
});

describe('arch:check debt', () => {
  it('репозиторий polis — без нарушений долга', async () => {
    expect(await debtReport(root)).toEqual([]);
  });

  it('маркер «Временное решение» в пакете без записи C-DEBT — нарушение', async () => {
    const dir = await project(
      'platform/kernel/src/x.ts',
      '// Временное решение: пока так',
    );
    const lines = await debtReport(dir);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('platform/kernel/src/x.ts');
  });

  it('маркер в scripts/ — не нарушение (tempMarkers.skip)', async () => {
    const dir = await project('scripts/x.ts', '// Временное решение');
    expect(await debtReport(dir)).toEqual([]);
  });
});

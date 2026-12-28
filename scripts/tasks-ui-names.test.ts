import { expect, it } from 'bun:test';
import { join } from 'node:path';
import { UiFileNames } from 'dmg-ui/testing';

const ROOT = join(import.meta.dir, '../platform/tasks-ui');

// Модулей в пакете два, а NM-01 ждёт одного на папку: «Сделанное» — своя папка.
const DONE = 'src/reports';

// Лежит вне `src`: иначе правило нашло бы нарушение в этом же файле.
it.each(['src', DONE])(
  'экраны пакета, %s: имена файлов по NM-01',
  async (module) => {
    const paths = [...new Bun.Glob('src/**/*.ts').scanSync(ROOT)]
      .filter((path) => path.startsWith(`${DONE}/`) === (module === DONE))
      .sort();
    const files = await Promise.all(
      paths.map(async (path) => ({
        path,
        text: await Bun.file(join(ROOT, path)).text(),
      })),
    );

    expect(files.length).toBeGreaterThan(0);
    expect(new UiFileNames({ module }).check(files)).toEqual([]);
  },
);

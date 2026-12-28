import { expect, it } from 'bun:test';
import { join } from 'node:path';
import { UiFileNames } from 'dmg-ui/testing';

const ROOT = join(import.meta.dir, '../platform/tasks-ui');

// Лежит вне `src`: иначе правило нашло бы нарушение в этом же файле.
it('экраны задач: имена файлов по NM-01', async () => {
  const paths = [...new Bun.Glob('src/**/*.ts').scanSync(ROOT)].sort();
  const files = await Promise.all(
    paths.map(async (path) => ({
      path,
      text: await Bun.file(join(ROOT, path)).text(),
    })),
  );

  expect(files.length).toBeGreaterThan(0);
  expect(new UiFileNames({ module: 'src' }).check(files)).toEqual([]);
});

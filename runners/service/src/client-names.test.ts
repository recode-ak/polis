import { afterEach, beforeEach, expect, it } from 'bun:test';
import { run } from '@polis/client';
import {
  type NamedProject,
  PROJECT_NAMES,
} from '@polis/domain/artifacts/testing';
import { useTempDir } from 'dmg-core/testing';

const home = useTempDir('client-names-');
let open: NamedProject[];
let server: Bun.Server<undefined>;
beforeEach(() => {
  server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: () => Response.json({ ok: true, value: open }),
  });
});
afterEach(() => server.stop(true));

// Те же примеры проходит приём — `project-dirs.test.ts`.
it.each(PROJECT_NAMES)(
  'клиент узнаёт проект, как приём: %s',
  async (...example) => {
    const [, projects, name, is] = example;
    open = projects;
    await Bun.write(
      home().file('.config/polis-client/config.json'),
      JSON.stringify({ url: server.url.origin, key: 'k', projects: {} }),
    );
    const out: string[] = [];

    const code = await run(['work', 'Печь греет.', '--project', name], {
      ...{ home: home().path, cwd: '/w', now: () => 0 },
      log: (line) => out.push(line),
      fail: () => {},
      stdin: async () => '',
    });

    expect([code, out.at(-1)]).toEqual(
      is === undefined ? [1, undefined] : [0, `записано: ${is}`],
    );
  },
);

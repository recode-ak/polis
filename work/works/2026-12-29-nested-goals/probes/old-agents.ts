// Запускает old-clients.sh: каталог с кодом тегов и сами теги. Прежний клиент агента — через нынешний приём.
import { Database } from 'bun:sqlite';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { UserCaller } from 'dmg-core';
import { expectOk, MemoryLogger, testTrace, testUuid } from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { App } from '../../../../runners/assembly/src/app';
import { IntakeKeys } from '../../../../runners/service/src/intake-keys';
import { IntakeServer } from '../../../../runners/service/src/intake-server';

const [out = '', ...tags] = Bun.argv.slice(2);
const ANNA = testUuid(1);
const KEY = 'a'.repeat(43);
const HOUR = 3_600_000;
let failed = 0;
const check = (what: string, isRight: boolean) => {
  console.log(`  ${isRight ? 'да ' : 'НЕТ'} ${what}`);
  if (!isRight) failed += 1;
};

for (const tag of [...tags, 'нынешний']) {
  console.log(`клиент агента ${tag}, сервис нынешний`);
  const home = mkdtempSync(join(tmpdir(), 'polis-old-agents-'));
  const logger = new MemoryLogger();
  const users = {
    people: [person({ uuid: ANNA, name: 'Анна', telegramId: 1 })],
  };
  let now = Date.now() - HOUR;
  const env = { mode: 'test' as const, dataDir: join(home, 'data'), users };
  const app = new App(env, { logger, clock: () => now });
  const keys = IntakeKeys.parse(`${KEY}:${ANNA}`);
  const server = IntakeServer.start(app, { port: 0, keys }, logger);
  try {
    const act = async (module: string, uc: string, input: object) =>
      expectOk(
        await app.dispatchByName(
          module,
          { uc, input },
          new UserCaller({ uuid: ANNA }),
          testTrace(),
        ),
      ) as Record<string, string>;
    const company = { name: 'Студия', leaderId: ANNA, basis: 'проба' };
    const { polisId } = await act('polis', 'registerPolis', company);
    const about = { result: 'Есть', managerId: ANNA };
    const site = { ...about, polisId, name: 'Сайт' };
    const { projectId } = await act('projects', 'createProject', site);
    const add = async (name: string) => {
      const goal = { ...about, goalId: projectId, name };
      const made = await act('projects', 'addGoal', goal);
      return made.projectId ?? '';
    };
    const menu = await add('Меню');
    await add('Цены');
    await act('projects', 'startGoal', { projectId: menu });
    now = Date.now();

    const main = 'runners/client/src/main.ts';
    const root = tag === 'нынешний' ? process.cwd() : join(out, tag);
    const cwd = join(home, 'site');
    mkdirSync(cwd);
    const run = async (...args: string[]) => {
      const proc = Bun.spawn(['bun', join(root, main), ...args], {
        ...{ cwd, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' },
        env: { PATH: process.env.PATH ?? '', HOME: home },
      });
      const said = await new Response(proc.stdout).text();
      const why = await new Response(proc.stderr).text();
      return { code: await proc.exited, said, why };
    };
    const config = {
      ...{ url: server.url, key: KEY },
      projects: { [cwd]: 'Студия/Сайт' },
    };
    await Bun.write(
      join(home, '.config/polis-client/config.json'),
      JSON.stringify(config),
    );

    const listed = await run('projects');
    const names = ['Сайт (этот каталог)', 'Сайт/Меню', 'Сайт/Цены'];
    check(
      'projects: код 0, все три имени',
      listed.code === 0 &&
        names.every((name) => listed.said.includes(`Студия/${name}`)),
    );
    const noted = await run('work', 'Меню открывается');
    check(
      'work: метка — с именем каталога, без вложенной',
      noted.code === 0 && noted.said.includes('"project":"Студия/Сайт"'),
    );

    await run();
    const row = (at: number, fields: object) =>
      `${JSON.stringify({
        ...{ uuid: `строка-${at}`, cwd, ...fields },
        timestamp: new Date(at).toISOString(),
      })}\n`;
    const [mark = ''] = noted.said.split('\n');
    const input = { file_path: join(cwd, 'a.ts') };
    const edit = [{ type: 'tool_use', name: 'Edit', input }];
    const result = [{ type: 'tool_result', content: `${mark}\n` }];
    const human = { type: 'user', origin: { kind: 'human' } };
    const start = Date.now() + 1000;
    await Bun.write(
      join(home, '.claude/projects/-site/s-1.jsonl'),
      [
        row(start, { ...human, message: { content: 'сделай' } }),
        row(start + 1, { type: 'assistant', message: { content: edit } }),
        row(start + 2, { type: 'user', message: { content: result } }),
      ].join(''),
    );
    await Bun.sleep(1100);
    const sent = await run();
    check(
      `проход: ${sent.said.trim()}`,
      sent.code === 0 && sent.said.includes('файлов 1') && sent.why === '',
    );
    const db = new Database(join(home, 'data/artifacts.db'), {
      readonly: true,
    });
    const owners = db
      .query<{ project: string }, []>('select project from session_project')
      .all();
    db.close();
    check(
      'работа — только у идущей вложенной',
      owners.length === 1 && owners[0]?.project === menu,
    );
  } finally {
    await server.stop();
    rmSync(home, { recursive: true, force: true });
  }
}
process.exitCode = failed > 0 ? 1 : 0;

# Подключает open-polis к чистому `dmg-core init --profile single` по docs/guides/connect.md. Зовёт run.sh.
import sys,os
n=sys.argv[1]
def sub(f,a,b,c=1):
    s=open(f).read(); assert a in s,(f,a); open(f,'w').write(s.replace(a,b) if c==0 else s.replace(a,b,c))
M=['polis','projects','labor','reports','history','apps']
D={'polis':'PolisModuleDef','projects':'ProjectsModuleDef','labor':'LaborModuleDef','reports':'ReportsModuleDef','history':'HistoryModuleDef','apps':'AppsModuleDef'}
for m in M:
    os.makedirs(f'src/platform/domain/{m}',exist_ok=True)
    open(f'src/platform/domain/{m}/contract.ts','w').write(f"export * from 'open-polis/{m}';\n")
f=f'src/platform/domain/{n}.app.ts'
sub(f,'// gen:imports',''.join(f"import {{ {D[m]} }} from './{m}/contract';\n" for m in sorted(M))+'// gen:imports')
sub(f,'// gen:modules',''.join(f'{D[m]}, ' for m in M)+'\n    // gen:modules')
sub('biome.json','"!dmg-core/agent"\n','"!dmg-core/agent",'+','.join(f'"!open-polis/{m}"' for m in M)+'\n',0)
f='src/runners/assembly/app.ts'
sub(f,'// gen:imports',"import { polis, projects, labor, reports, history, apps } from 'open-polis/connect';\n// gen:imports")
sub(f,'// gen:modules',''.join(f'{m}(env.openPolis), ' for m in M)+'\n      // gen:modules')
f='src/runners/assembly/app.types.ts'
sub(f,"import type { AppUser }","import type { OpenPolisSource } from 'open-polis/connect';\nimport type { AppUser }")
sub(f,"  readonly dataDir: string;\n","  readonly dataDir: string;\n  readonly openPolis: OpenPolisSource;\n")
open('src/runners/assembly/open-polis.test.ts','w').write('''import { expect, it } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { UserCaller } from 'dmg-core';
import { MemoryLogger, testTrace } from 'dmg-core/testing';
import { company, project } from 'open-polis/connect';
import {
  GetPolisUcDef,
  PolisModuleDef,
} from '../../platform/domain/polis/contract';
import {
  CreateTaskUcDef,
  GetProjectUcDef,
  ProjectsModuleDef,
} from '../../platform/domain/projects/contract';
import { App } from './app';

const anna = 'a41d9e07-58c2-4f3b-8b6a-7d20c95e13f8';
const polisId = '3f0c8a52-6d1e-4b7a-9c35-2e8f41d07b96';
const projectId = 'e95a3c18-7f46-42d0-b8e1-03c7d6fa492b';

it('open-polis: два чтения и действие', async () => {
  const app = new App(
    {
      mode: 'test',
      dataDir: mkdtempSync(join(tmpdir(), 'probe-')),
      openPolis: {
        companies: [
          company({ polisId, name: 'Бюро', leader: { personId: anna, name: 'Анна' } }),
        ],
        projects: [
          project({ projectId, polisId, name: 'Сайт', result: 'Готов', manager: anna, stages: [] }),
        ],
      },
    },
    { logger: new MemoryLogger() },
  );
  const caller = new UserCaller({ uuid: anna, hasRole: () => false });
  const ask = [
    await app.api.dispatch(PolisModuleDef, GetPolisUcDef.command({ polisId }), caller, testTrace()),
    await app.api.dispatch(ProjectsModuleDef, GetProjectUcDef.command({ projectId }), caller, testTrace()),
    await app.api.dispatch(
      ProjectsModuleDef,
      CreateTaskUcDef.command({ taskId: crypto.randomUUID(), polisId, assigneeId: anna, text: 'Полить' }),
      caller,
      testTrace(),
    ),
  ];
  expect(ask.map(({ ok }) => ok)).toEqual([true, true, true]);
});
''')

# Источник — и заготовкам каркаса: поле обязательное.
none='openPolis: { companies: [] }'
for f in ['src/runners/assembly/app.test.ts','src/runners/cli/runner-cli.test.ts']:
    sub(f,'dataDir: dir }','dataDir: dir, '+none+' }',0)
sub('src/runners/cli/runner-env.test.ts','dataDir: DIR,','dataDir: DIR, '+none+',')
sub('src/runners/cli/runner-env.ts','dataDir: RunnerEnv.dataDir(this.vars.APP_DATA_DIR),','dataDir: RunnerEnv.dataDir(this.vars.APP_DATA_DIR), '+none+',')

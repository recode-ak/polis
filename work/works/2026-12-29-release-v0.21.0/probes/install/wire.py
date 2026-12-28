# Подключает open-polis к чистому каркасу `dmg-core init` по docs/guides/connect.md. Зовёт run.sh.
import json, os, sys
profile, name, pkg = sys.argv[1:]
mono = profile == 'monorepo'
domain, backend, assembly, cli = ('platform/domain/src', 'backend/shop/src', 'runners/assembly/src', 'runners/cli/src') if mono else ('src/platform/domain', 'src/backend/shop', 'src/runners/assembly', 'src/runners/cli')
def sub(f, a, b, all=False):
    s = open(f).read(); assert a in s, (f, a); open(f, 'w').write(s.replace(a, b) if all else s.replace(a, b, 1))
def write(f, s):
    os.makedirs(os.path.dirname(f) or '.', exist_ok=True); open(f, 'w').write(s)
# Строка open-polis — каждому, кто импортирует: в monorepo это домен, сборка и раннер.
for f in (['platform/domain/package.json', 'runners/assembly/package.json', 'runners/cli/package.json'] if mono else ['package.json']):
    d = json.load(open(f)); d['dependencies']['open-polis'] = pkg; write(f, json.dumps(d, indent=2) + '\n')
M = ['polis', 'projects', 'labor', 'reports', 'history', 'apps']
D = {m: m.capitalize() + 'ModuleDef' for m in M}
for m in M: write(f'{domain}/{m}/contract.ts', f"export * from 'open-polis/{m}';\n")
f = f'{domain}/{name}.app.ts'
sub(f, '// gen:imports', ''.join(f"import {{ {D[m]} }} from './{m}/contract';\n" for m in M) + '// gen:imports')
sub(f, '// gen:modules', ''.join(f'{D[m]}, ' for m in M) + '\n    // gen:modules')
sub('biome.json', '"!dmg-core/agent"', '"!dmg-core/agent",' + ','.join(f'"!open-polis/{m}"' for m in M), True)
f = f'{assembly}/app.ts'
sub(f, '// gen:imports', "import { polis, projects, labor, reports, history, apps } from 'open-polis/connect';\n// gen:imports")
sub(f, '      // gen:modules', '      ' + ''.join(f'{m}(env.openPolis), ' for m in M) + '\n      // gen:modules')
f = f'{assembly}/app.types.ts'
sub(f, 'import type { AppUser }', "import type { OpenPolisSource } from 'open-polis/connect';\nimport type { AppUser }")
sub(f, '  readonly dataDir: string;\n', '  readonly dataDir: string;\n  readonly openPolis: OpenPolisSource;\n')

# Свои операции: чтения и пример «Цели внутри цели» из connect-projects.md.
head = "import { allowAll, F, UseCaseDef } from 'dmg-core';\nimport * as v from 'valibot';\n"
tail = "import { OrderArDef } from '../order.ar';\n"
common = "  aggregate: OrderArDef,\n  callers: ['user'],\n  policy: allowAll,\n"
write(f'{domain}/shop/order/uc/show-work.uc.ts', head + '''import { ListAppsUcDef } from '../../../apps/contract';
import { GetProjectWorkUcDef } from '../../../labor/contract';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { GetProjectUcDef, ListNestedGoalsUcDef, ProjectErrors } from '../../../projects/contract';
import { GetReportingMarkUcDef, GetSummaryTimeUcDef, ListDaySummariesUcDef } from '../../../reports/contract';
''' + tail + '''
export const ShowWorkUcDef = UseCaseDef.define({
  name: 'showWork', label: 'Показать дело', description: 'Дело, его полис, вложенные и сделанное', type: 'query',
''' + common + '''  input: v.object({ projectId: GetProjectUcDef.input.entries.projectId }),
  output: v.object({ polis: F.string('Полис'), project: F.string('Дело'), steps: v.pipe(v.array(v.string()), v.description('Ход вложенных')), topics: F.int('Тем'), apps: F.int('Приложений'), summaries: F.int('Итогов'), hour: F.int('Час итога'), mark: F.string('Метка') }),
  errors: [ProjectErrors.NOT_FOUND, PolisErrors.NOT_FOUND],
  emits: [],
  calls: [GetProjectUcDef, GetPolisUcDef, GetProjectWorkUcDef, ListAppsUcDef, ListNestedGoalsUcDef, ListDaySummariesUcDef, GetSummaryTimeUcDef, GetReportingMarkUcDef],
});
''')
write(f'{domain}/shop/order/uc/split-goal.uc.ts', head + '''import { PolisErrors } from '../../../polis/contract';
import { AcceptGoalUcDef, AddGoalUcDef, ProjectErrors, StartGoalUcDef, SubmitGoalUcDef } from '../../../projects/contract';
''' + tail + '''
export const SplitGoalUcDef = UseCaseDef.define({
  name: 'splitGoal', label: 'Сделать меню', description: 'Вложенная цель от заведения до приёмки', type: 'command',
''' + common + '''  input: v.object({ goalId: F.uuid('внешней'), menu: F.uuid('новой вложенной') }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND, PolisErrors.NOT_FOUND, ProjectErrors.ID_TAKEN, PolisErrors.OWNER_APP_OTHER, PolisErrors.OWNER_APP_ABSENT,
    PolisErrors.CLOSED, ProjectErrors.HAS_OWN_POLIS, ProjectErrors.CLOSED, ProjectErrors.GOAL_WRONG_STATE, ProjectErrors.PLAN_BUSY,
    ProjectErrors.MANAGER_NOT_MEMBER, ProjectErrors.NAME_TAKEN, ProjectErrors.NOT_NESTED, ProjectErrors.INSIDE_OPEN,
    ProjectErrors.ACCEPTOR_DECIDES, ProjectErrors.CUSTOMER_ABSENT,
  ],
  emits: [],
  calls: [AddGoalUcDef, StartGoalUcDef, SubmitGoalUcDef, AcceptGoalUcDef],
});
''')
write(f'{domain}/shop/order/uc/mark-goal.uc.ts', head + '''import { PolisErrors } from '../../../polis/contract';
import { ProjectErrors } from '../../../projects/contract';
import { SetReportingMarkUcDef } from '../../../reports/contract';
''' + tail + '''
export const MarkGoalUcDef = UseCaseDef.define({
  name: 'markGoal', label: 'Итог составляем сами', description: 'Метка «авто» на цели', type: 'command',
''' + common + '''  input: v.object({ goalId: F.uuid('цели') }),
  output: v.object({}),
  errors: [ProjectErrors.NOT_FOUND, PolisErrors.NOT_FOUND, PolisErrors.OWNER_APP_OTHER],
  emits: [],
  calls: [SetReportingMarkUcDef],
});
''')
with open(f'{domain}/shop/contract.ts', 'a') as c: c.write("export { ShowWorkUcDef } from './order/uc/show-work.uc';\nexport { SplitGoalUcDef } from './order/uc/split-goal.uc';\nexport { MarkGoalUcDef } from './order/uc/mark-goal.uc';\n")
f = f'{domain}/shop/shop.module.ts'
sub(f, '// gen:defs:imports', ''.join(f"import {{ {D[m]} }} from '../{m}/contract';\n" for m in ['polis', 'projects', 'labor', 'reports', 'apps']) + '// gen:defs:imports')
sub(f, '// gen:defs:dependsOn', 'PolisModuleDef, ProjectsModuleDef, LaborModuleDef, ReportsModuleDef, AppsModuleDef,\n    // gen:defs:dependsOn')
at = (lambda m: f'@{name}/domain/{m}') if mono else (lambda m: f'../../../../platform/domain/{m}')
def impl(file, cls, defs, body):
    imports = ''.join(f"import {{ {', '.join(names)} }} from '{at(m)}/contract';\n" for m, names in defs.items())
    write(f'{backend}/order/uc/{file}.uc.ts', f'''import {{ type Caller, type Identified, type OutputOf, ok, type Trace }} from 'dmg-core';
import {{ type ParsedInputOf, UseCaseFromDef }} from 'dmg-core/app';
{imports}import {{ type ShopModuleDef, {cls}Def }} from '{at('shop')}';
import type {{ ShopDeps }} from '../../shop.module';

type Input = ParsedInputOf<typeof {cls}Def>;
type Loaded = Record<never, never>;
type Fetched = {{ readonly shown: OutputOf<typeof {cls}Def> }};

export class {cls} extends UseCaseFromDef<typeof {cls}Def, ShopDeps, Loaded, Identified, Fetched> {{
  constructor(deps: ShopDeps, module: typeof ShopModuleDef) {{ super({cls}Def, deps, module); }}
  protected async load() {{ return ok({{}}); }}
  protected override async fetch(input: Input, _loaded: Loaded, caller: Caller<Identified>, trace: Trace) {{
{body}  }}
  protected async execute(_input: Input, {{ shown }}: Loaded & Fetched) {{ return ok(shown); }}
}}
''')
    os.remove(f'{backend}/order/uc/{file}.uc.test.ts')
impl('show-work', 'ShowWorkUc', {'apps': ['ListAppsUcDef'], 'labor': ['GetProjectWorkUcDef'], 'polis': ['GetPolisUcDef'], 'projects': ['GetProjectUcDef', 'ListNestedGoalsUcDef'], 'reports': ['GetReportingMarkUcDef', 'GetSummaryTimeUcDef', 'ListDaySummariesUcDef']}, '''    const { projectId } = input;
    const project = await this.call(GetProjectUcDef, { projectId }, caller, trace);
    if (!project.ok) return project;
    const polis = await this.call(GetPolisUcDef, { polisId: project.value.polis.polisId }, caller, trace);
    if (!polis.ok) return polis;
    const work = await this.call(GetProjectWorkUcDef, { projectId }, caller, trace);
    if (!work.ok) return work;
    const apps = await this.call(ListAppsUcDef, {}, caller, trace);
    if (!apps.ok) return apps;
    const nested = await this.call(ListNestedGoalsUcDef, { goalId: projectId }, caller, trace);
    if (!nested.ok) return nested;
    const day = { from: '2027-01-05', to: '2027-01-11' };
    const days = await this.call(ListDaySummariesUcDef, { goalId: projectId, ...day }, caller, trace);
    if (!days.ok) return days;
    const { polisId } = project.value.polis;
    const time = await this.call(GetSummaryTimeUcDef, { polisId }, caller, trace);
    if (!time.ok) return time;
    const mark = await this.call(GetReportingMarkUcDef, { goalId: projectId }, caller, trace);
    if (!mark.ok) return mark;
    return ok({ shown: {
      polis: polis.value.name, project: project.value.name, topics: work.value.topics.length,
      steps: nested.value.map(({ name, step }) => `${name}: ${step}`), apps: apps.value.apps.length,
      summaries: days.value.summaries.length, hour: time.value.hour, mark: mark.value.active?.mark ?? 'нет',
    } });
''')
impl('split-goal', 'SplitGoalUc', {'projects': ['AcceptGoalUcDef', 'AddGoalUcDef', 'StartGoalUcDef', 'SubmitGoalUcDef']}, '''    const { goalId, menu } = input;
    const added = await this.call(AddGoalUcDef, { goalId, projectId: menu, name: 'Меню', result: 'Блюда с ценами',
      check: 'Открыть с телефона' }, caller, trace);
    if (!added.ok) return added;
    const started = await this.call(StartGoalUcDef, { projectId: menu }, caller, trace);
    if (!started.ok) return started;
    const sent = await this.call(SubmitGoalUcDef, { projectId: menu, ready: 'Меню на сайте', where: 'example.org' }, caller, trace);
    if (!sent.ok) return sent;
    const accepted = await this.call(AcceptGoalUcDef, { projectId: menu, words: 'Всё верно', basis: 'own' }, caller, trace);
    return accepted.ok ? ok({ shown: {} }) : accepted;
''')
impl('mark-goal', 'MarkGoalUc', {'reports': ['SetReportingMarkUcDef']}, '''    const { goalId } = input;
    const marked = await this.call(SetReportingMarkUcDef, { goalId, mark: 'auto' }, caller, trace);
    return marked.ok ? ok({ shown: {} }) : marked;
''')
defs = f'@{name}/domain/shop/contract' if mono else '../../platform/domain/shop/contract'
write(f'{assembly}/open-polis.test.ts', '''import { expect, it } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { UserCaller } from 'dmg-core';
import { expectOk, MemoryLogger, testTrace } from 'dmg-core/testing';
import { company, project } from 'open-polis/connect';
import { MarkGoalUcDef, ShopModuleDef, ShowWorkUcDef, SplitGoalUcDef } from '%s';
import { App } from './app';

const anna = 'a41d9e07-58c2-4f3b-8b6a-7d20c95e13f8';
const polisId = '3f0c8a52-6d1e-4b7a-9c35-2e8f41d07b96';
const projectId = 'e95a3c18-7f46-42d0-b8e1-03c7d6fa492b';

it('open-polis: своя операция с чтениями и своя с действиями', async () => {
  const app = new App(
    {
      mode: 'test',
      dataDir: mkdtempSync(join(tmpdir(), 'probe-')),
      openPolis: {
        companies: [company({ polisId, name: 'Бюро', leader: { personId: anna, name: 'Анна' } })],
        projects: [project({ projectId, polisId, name: 'Сайт', result: 'Готов', manager: anna, stages: [] })],
      },
    },
    { logger: new MemoryLogger() },
  );
  const caller = new UserCaller({ uuid: anna, hasRole: () => false });
  const split = SplitGoalUcDef.command({ goalId: projectId, menu: crypto.randomUUID() });
  expectOk(await app.api.dispatch(ShopModuleDef, split, caller, testTrace()));
  expectOk(await app.api.dispatch(ShopModuleDef, MarkGoalUcDef.command({ goalId: projectId }), caller, testTrace()));
  const show = ShowWorkUcDef.command({ projectId });
  const seen = expectOk(await app.api.dispatch(ShopModuleDef, show, caller, testTrace()));
  expect(seen).toMatchObject({ polis: 'Бюро', project: 'Сайт', steps: ['Меню: accepted'], topics: 0, summaries: 0, hour: 5, mark: 'auto' });
  expect(seen.apps).toBeGreaterThan(0);
});
''' % defs)

# Источник — и заготовкам каркаса: поле обязательное. Собирает его раннер.
none = 'openPolis: { companies: [] }'
for f in [f'{assembly}/app.test.ts', f'{cli}/runner-cli.test.ts']: sub(f, 'dataDir: dir }', 'dataDir: dir, ' + none + ' }', True)
sub(f'{cli}/runner-env.test.ts', 'dataDir: DIR,', 'dataDir: DIR, ' + none + ',')
f = f'{cli}/runner-env.ts'
sub(f, 'dataDir: RunnerEnv.dataDir(this.vars.APP_DATA_DIR),', 'dataDir: RunnerEnv.dataDir(this.vars.APP_DATA_DIR), openPolis: NO_COMPANIES,')
sub(f, 'const MODES', 'const NO_COMPANIES: OpenPolisSource = { companies: [] };\nconst MODES')
sub(f, "import type { AppMode } from 'dmg-core/app';", "import type { AppMode } from 'dmg-core/app';\nimport type { OpenPolisSource } from 'open-polis/connect';")

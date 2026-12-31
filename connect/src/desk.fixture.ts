import {
  allowAll,
  type Caller,
  CoreErrors,
  F,
  type Identified,
  ModuleDef,
  ok,
  UseCaseDef,
} from 'dmg-core';
import {
  type ModuleDeps,
  ModuleFromDef,
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import { ActivitiesModuleDef, ActivityErrors } from './activities';
import { PolisErrors, PolisModuleDef } from './polis';
import { ProjectErrors, ProjectsModuleDef, TaskErrors } from './projects';

// Свой модуль приложения: операция «Передать» зовёт любую операцию договора,
// как звала бы одну — через `calls` и `this.call`. Вход и ответ — строка JSON:
// их вид зависит от того, кого зовут.

const OPEN = [
  ...PolisModuleDef.useCases,
  ...ProjectsModuleDef.useCases,
  ...ActivitiesModuleDef.useCases,
];

export const PassUcDef = UseCaseDef.define({
  name: 'pass',
  label: 'Передать',
  description: 'Зовёт названную операцию открытого модуля от имени человека.',
  type: 'command',
  // Своих записей у модуля нет, а агрегат операции обязателен.
  aggregate: ProjectsModuleDef.aggregates[0],
  callers: ['guest', 'user'],
  policy: allowAll,
  calls: OPEN,
  input: F.string('Команда'),
  output: F.string('Ответ'),
  errors: [
    ...Object.values(PolisErrors),
    ...Object.values(ProjectErrors),
    ...Object.values(TaskErrors),
    ...Object.values(ActivityErrors),
  ],
});

export const DeskModuleDef = ModuleDef.define({
  name: 'desk',
  label: 'Стол',
  description: 'Модуль приложения-потребителя.',
  dependsOn: [PolisModuleDef, ProjectsModuleDef, ActivitiesModuleDef],
  aggregates: [],
  useCases: [PassUcDef],
  reactions: [],
  jobs: [],
});

class PassUc extends UseCaseFromDef<
  typeof PassUcDef,
  ModuleDeps,
  object,
  Identified
> {
  constructor(deps: ModuleDeps, module: typeof DeskModuleDef) {
    super(PassUcDef, deps, module);
  }

  protected async load() {
    return ok({});
  }

  protected async execute(
    said: ParsedInputOf<typeof PassUcDef>,
    _: object,
    _uow: UnitOfWork,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const { module, uc, input } = JSON.parse(said);
    const def = OPEN.find(({ name }) => name === uc);
    if (def === undefined) {
      return CoreErrors.OPERATION_NOT_FOUND.err({ module, uc });
    }
    const res = await this.call(def, input, caller, trace);
    return res.ok ? ok(JSON.stringify(res.value)) : res;
  }
}

export const createDeskModule = (deps: ModuleDeps) =>
  new ModuleFromDef<typeof DeskModuleDef, ModuleDeps, Identified>(
    DeskModuleDef,
    { useCases: { pass: PassUc }, reactions: {}, jobs: {} },
    deps,
  );

import { beforeEach, describe, expect, it } from 'bun:test';
import {
  ProjectsModuleDef,
  SplitStageUcDef,
  StopProjectUcDef,
} from '@polis/domain/projects';
import { IssueText } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE } from 'dmg-core/testing';
import * as v from 'valibot';
import { createProjectsModule } from '../../projects.module';
import {
  as,
  LEADER,
  PROJECT,
  ProjectUcStand,
  VERA,
} from './project-uc.fixture';

/** Все тексты, которые человек вводит в действиях, и их пределы. */
const LINE = 500;
const BLOCK = 4000;
const TEXTS: Readonly<Record<string, number>> = {
  'createProject.name': LINE,
  'createProject.result': BLOCK,
  'createProject.customer': LINE,
  'turnIntoGoal.name': LINE,
  'turnIntoGoal.result': BLOCK,
  'changeProject.name': LINE,
  'changeProject.result': BLOCK,
  'changeProject.customer': LINE,
  'changeProject.check': BLOCK,
  'changeProject.reason': BLOCK,
  'assignManager.reason': BLOCK,
  'assignAcceptor.reason': BLOCK,
  'stopProject.reason': BLOCK,
  'cancelProject.reason': BLOCK,
  'completeProject.words': BLOCK,
  'transferProject.reason': BLOCK,
  'giveOwnPolis.reason': BLOCK,
  'changePolisKind.basis': LINE,
  'changePolisKind.result': BLOCK,
  'addStage.name': LINE,
  'addStage.result': BLOCK,
  'addStage.check': BLOCK,
  'changeStage.name': LINE,
  'changeStage.result': BLOCK,
  'changeStage.check': BLOCK,
  'changeStage.reason': BLOCK,
  'moveStageDue.reason': BLOCK,
  'removeStage.reason': BLOCK,
  'splitStage.parts.name': LINE,
  'splitStage.parts.result': BLOCK,
  'splitStage.parts.check': BLOCK,
  'splitStage.reason': BLOCK,
  'submitStage.ready': BLOCK,
  'submitStage.where': BLOCK,
  'acceptStage.words': BLOCK,
  'acceptStage.saidBy': LINE,
  'returnStage.words': BLOCK,
  'returnStage.saidBy': LINE,
  'correctWords.text': BLOCK,
  'createTask.text': LINE,
  'changeTask.text': LINE,
  'assignTask.reason': BLOCK,
  'completeTask.words': BLOCK,
  'sayTaskWords.text': BLOCK,
  'declineTask.reason': BLOCK,
  'cancelTask.reason': BLOCK,
  'openAppTask.kind': LINE,
  'openAppTask.key': LINE,
  'openAppTask.text': LINE,
  'closeAppTask.kind': LINE,
  'closeAppTask.key': LINE,
  'syncAppTasks.kind': LINE,
  'syncAppTasks.items.key': LINE,
  'syncAppTasks.items.text': LINE,
  'importGoal.name': LINE,
  'importGoal.result': BLOCK,
  'importGoal.kind': LINE,
  'importGoal.lessons.key': LINE,
  'importGoal.lessons.text': LINE,
  'addGoal.name': LINE,
  'addGoal.result': BLOCK,
  'addGoal.check': BLOCK,
  'submitGoal.ready': BLOCK,
  'submitGoal.where': BLOCK,
  'acceptGoal.words': BLOCK,
  'acceptGoal.saidBy': LINE,
  'returnGoal.words': BLOCK,
  'returnGoal.saidBy': LINE,
};

/** Скрыты в журнале операций: своего текста отказа у них нет, говорит ядро. */
const HIDDEN = ['completeTask.words', 'sayTaskWords.text'];

type Fields = Readonly<Record<string, v.GenericSchema>>;

const hasFields = (schema: object): schema is { entries: Fields } =>
  'entries' in schema;

/** Вход, поля которого зависят от одного из них. */
const hasOptions = (schema: object): schema is { options: object[] } =>
  'options' in schema;

const isList = (schema: object): schema is { item: object } => 'item' in schema;

/** Поля входа и частей внутри него: «действие.поле» → схема. */
function walk(path: string, schema: object): [string, v.GenericSchema][] {
  if (!hasFields(schema)) {
    const options = hasOptions(schema) ? schema.options : [];
    return options.flatMap((option) => walk(path, option));
  }
  return Object.entries(schema.entries).flatMap(([name, field]) => {
    const at = `${path}.${name}`;
    return isList(field) ? walk(at, field.item) : [[at, field]];
  });
}

const fields = new Map(
  ProjectsModuleDef.useCases
    .filter((uc) => uc.type === 'command')
    .flatMap((uc) => walk(uc.name, uc.input)),
);

const messages = (schema: v.GenericSchema, text: string) =>
  v.safeParse(schema, text).issues?.map((issue) => IssueText.of(schema, issue));

let stand: ProjectUcStand;
beforeEach(() => {
  stand = new ProjectUcStand();
  stand.seed();
});

describe('пределы длины во входе действий «Проектов»', () => {
  it('тексты действий — ровно эти: новое поле без предела не пройдёт', () => {
    const texts = [...fields]
      .filter(([, schema]) => v.safeParse(schema, 'a').success)
      .map(([name]) => name);

    expect(texts.sort()).toEqual(Object.keys(TEXTS).sort());
  });

  it.each(Object.entries(TEXTS))('%s — до %i знаков', (name, max) => {
    const schema = fields.get(name) ?? v.never();

    expect(messages(schema, 'я'.repeat(max))).toBeUndefined();
    expect(messages(schema, 'я'.repeat(max + 1))).toEqual([
      HIDDEN.includes(name)
        ? 'Значение не подходит'
        : `Слишком длинно: можно до ${max} знаков`,
    ]);
  });

  it('длинная причина — отказ действия, ничего не записано', async () => {
    const module = createProjectsModule(stand.deps);
    const input = { projectId: PROJECT, reason: 'я'.repeat(BLOCK + 1) };

    const res = await module.dispatch(
      StopProjectUcDef.command(input),
      as(LEADER),
      TEST_TRACE,
    );

    expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
      { path: 'reason', message: `Слишком длинно: можно до ${BLOCK} знаков` },
    ]);
    stand.expectNothingWritten();
  });
});

describe('частей при делении стадии — не больше 20', () => {
  const split = (count: number) => {
    const parts = Array.from({ length: count }, (_, at) => ({
      name: `Часть ${at + 1}`,
      result: 'Готово',
      check: 'Открыть',
    }));
    const input = { projectId: PROJECT, stage: 1, parts, reason: 'Дробим' };
    return createProjectsModule(stand.deps).dispatch(
      SplitStageUcDef.command(input),
      as(VERA),
      TEST_TRACE,
    );
  };

  it('20 частей — стадия разделена', async () => {
    expectOk(await split(20));
  });

  it('21 часть — отказ, ничего не записано', async () => {
    const res = await split(21);

    expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
      { path: 'parts', message: 'Частей слишком много: можно до 20' },
    ]);
    stand.expectNothingWritten();
  });
});

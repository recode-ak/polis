import { describe, expect, it } from 'bun:test';
import {
  DescribePolisUcDef,
  PolisModuleDef,
  RegisterPolisUcDef,
} from '@polis/domain/polis';
import { IssueText } from 'dmg-core';
import { expectErr, TEST_TRACE } from 'dmg-core/testing';
import * as v from 'valibot';
import { createPolisModule } from '../../polis.module';
import { as, LEADER, POLIS, PolisUcStand } from './polis-uc.fixture';

/** Все тексты, которые человек вводит в действиях, и их пределы. */
const LINE = 500;
const BLOCK = 4000;
const TEXTS: Readonly<Record<string, number>> = {
  'registerPolis.name': LINE,
  'registerPolis.description': BLOCK,
  'registerPolis.basis': LINE,
  'foundPolis.name': LINE,
  'foundPolis.description': BLOCK,
  'foundPolis.basis': LINE,
  'describePolis.description': BLOCK,
  'renamePolis.name': LINE,
  'setVoicePath.text': BLOCK,
  'acceptMember.basis': LINE,
  'grantVoice.basis': LINE,
  'revokeVoice.basis': LINE,
  'excludeMember.basis': LINE,
  'leavePolis.basis': LINE,
  'addOrganizer.basis': LINE,
  'removeOrganizer.basis': LINE,
  'enterPolis.basis': LINE,
  'changeLeader.basis': BLOCK,
  'setOwnerApp.basis': LINE,
  'addParticipant.basis': LINE,
  'endParticipation.basis': LINE,
  'leaveParticipation.basis': LINE,
  'setOutcome.outcome': LINE,
  'setOutcome.basis': LINE,
};

/** Предел зависит от записи: ставит его операция, `correct-basis.uc.test.ts`. */
const BY_RECORD = ['correctBasis.basis'];

/** Составляют «Проекты» из имени дела: длиннее имени, а человек их не вводит. */
const BY_PROJECTS = ['closePolis.basis', 'setPolisKind.basis'];

type Fields = Readonly<Record<string, v.GenericSchema>>;

const hasFields = (schema: object): schema is { entries: Fields } =>
  'entries' in schema;

/** Поля входа каждого действия модуля: «действие.поле» → схема. */
const fields = new Map(
  PolisModuleDef.useCases
    .filter((uc) => uc.type === 'command')
    .flatMap((uc) => {
      const input: object = uc.input;
      const entries = hasFields(input) ? Object.entries(input.entries) : [];
      return entries.map(([name, schema]) => [`${uc.name}.${name}`, schema]);
    }),
);

const messages = (schema: v.GenericSchema, text: string) =>
  v.safeParse(schema, text).issues?.map((issue) => IssueText.of(schema, issue));

describe('пределы длины во входе действий «Полиса»', () => {
  it('тексты действий — ровно эти: новое поле без предела не пройдёт', () => {
    const texts = [...fields]
      .filter(([, schema]) => v.safeParse(schema, 'a').success)
      .map(([name]) => name);

    const known = [...Object.keys(TEXTS), ...BY_RECORD, ...BY_PROJECTS];
    expect(texts.sort()).toEqual(known.sort());
  });

  it.each(Object.entries(TEXTS))('%s — до %i знаков', (name, max) => {
    const schema = fields.get(name) ?? v.never();

    expect(messages(schema, 'я'.repeat(max))).toBeUndefined();
    expect(messages(schema, 'я'.repeat(max + 1))).toEqual([
      `Слишком длинно: можно до ${max} знаков`,
    ]);
  });

  it('длинное описание — отказ действия, ничего не записано', async () => {
    const stand = new PolisUcStand();
    stand.seed();
    const module = createPolisModule(stand.deps);
    const input = { polisId: POLIS, description: 'я'.repeat(BLOCK + 1) };

    const res = await module.dispatch(
      DescribePolisUcDef.command(input),
      as(LEADER),
      TEST_TRACE,
    );

    expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
      {
        path: 'description',
        message: `Слишком длинно: можно до ${BLOCK} знаков`,
      },
    ]);
    stand.expectNothingWritten();
  });

  it('длинное имя — отказ регистрации, компании нет', async () => {
    const stand = new PolisUcStand();
    const module = createPolisModule(stand.deps);

    const res = await module.dispatch(
      RegisterPolisUcDef.command({
        name: 'я'.repeat(LINE + 1),
        leaderId: LEADER,
        basis: 'так решили',
      }),
      as(LEADER),
      TEST_TRACE,
    );

    expectErr(res, 'INPUT_VALIDATION');
    stand.expectNothingWritten();
  });
});

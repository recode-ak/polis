import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { expectOk, TEST_NOW, testUuid, useTempDir } from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { consumer } from './consumer.fixture';
import { LiveService } from './live-service.fixture';

// Предел длины стоит только во входе действий. Записанное раньше — без
// предела — читается из файлов всеми чтениями и историей, как лежит: запись — и
// в самом объекте, и событием.

const [ANNA, BORIS, VERA] = [testUuid(1), testUuid(2), testUuid(3)];
const POLIS = testUuid('polis');
const PROJECT = testUuid('project');

const dir = useTempDir('open-polis-long-');
let service: LiveService;
let said: string[];
let companyName: string;

/** Текст длиннее любого предела; помнит себя, чтобы найтись в ответах. */
const long = (label: string) => {
  const text = `${label} ${'я'.repeat(4000)}`;
  said.push(text);
  return text;
};

type Said = { readonly kind: string; readonly [field: string]: unknown };

/** Строка файла: записи нумеруются по порядку, автор — названный. */
const row = (uuid: string, fields: object, records: Said[]) => ({
  uuid,
  createdAt: TEST_NOW,
  updatedAt: TEST_NOW,
  version: 1,
  ...fields,
  records: records.map(
    (record, at): Said => ({ no: at + 1, at: TEST_NOW, by: ANNA, ...record }),
  ),
});

const company = () => {
  companyName = long('имя компании');
  return row(POLIS, { leaderId: ANNA }, [
    { kind: 'registered', name: companyName },
    { kind: 'described', text: long('описание') },
    { kind: 'voicePath', text: long('путь к голосу') },
    {
      ...{ kind: 'accepted', personId: BORIS, voice: false },
      ...{ basis: long('основание') },
    },
  ]);
};

type Row = ReturnType<typeof row>;

/** Записи строки — событиями: своё имя у текста и что было до перемены. */
const eventsOf = (group: string, { uuid: objectId, records }: Row) =>
  records.map((record) => {
    const { kind, text, ...said } = record;
    const extra: Record<string, object> = {
      registered: { personId: ANNA },
      described: { description: text, was: { description: null } },
      voicePath: { voicePath: text, was: { voicePath: null } },
      changed: { was: {} },
      managerAssigned: { was: { managerId: BORIS } },
      stageChanged: { was: {} },
      stageDueMoved: { was: { due: null } },
      wordsCorrected: { text, was: { text: 'было' } },
    };
    const head = { uuid: crypto.randomUUID(), objectId };
    return { ...head, event: `${group}.${kind}`, ...said, ...extra[kind] };
  });

const stage = (label: string) => ({
  name: long(`имя стадии ${label}`),
  result: long(`будет готово ${label}`),
  check: long(`проверка ${label}`),
});

const project = () => {
  const done = { stage: 1, ready: long('что готово'), where: long('где') };
  return row(PROJECT, { polisId: POLIS }, [
    {
      kind: 'created',
      name: long('имя проекта'),
      result: long('результат'),
      managerId: BORIS,
      customer: long('заказчик'),
    },
    { kind: 'stageAdded', stage: 1, ...stage('первой') },
    {
      kind: 'stageChanged',
      stage: 1,
      ...stage('после правки'),
      reason: long('причина правки стадии'),
    },
    { kind: 'stageStarted', stage: 1 },
    { kind: 'stageSubmitted', ...done },
    { kind: 'stageReturned', stage: 1, words: long('что доделать') },
    { kind: 'stageSubmitted', ...done },
    {
      kind: 'stageAccepted',
      stage: 1,
      words: long('слова приёмки'),
      customer: long('заказчик на день приёмки'),
    },
    {
      kind: 'wordsCorrected',
      record: 8,
      field: 'words',
      text: long('новые слова'),
    },
    { kind: 'stageAdded', stage: 2, ...stage('второй') },
    {
      kind: 'stageDueMoved',
      stage: 2,
      due: '2027-06-01',
      reason: long('причина срока'),
    },
    { kind: 'stageSplit', stage: 2, reason: long('причина деления') },
    { kind: 'stageAdded', stage: 3, splitFrom: 2, ...stage('части А') },
    { kind: 'stageAdded', stage: 4, splitFrom: 2, ...stage('части Б') },
    { kind: 'stageRemoved', stage: 4, reason: long('причина снятия') },
    {
      kind: 'changed',
      name: long('новое имя проекта'),
      result: long('новый результат'),
      customer: long('новый заказчик'),
      reason: long('причина правки проекта'),
    },
    {
      kind: 'managerAssigned',
      managerId: ANNA,
      reason: long('причина смены'),
    },
    { kind: 'stopped', reason: long('причина остановки') },
  ]);
};

beforeEach(async () => {
  said = [];
  const { path } = dir();
  const [made, planned] = [company(), project()];
  await Bun.write(`${path}/polis.polis.json`, JSON.stringify([made]));
  await Bun.write(`${path}/projects.project.json`, JSON.stringify([planned]));
  const events = [
    ...eventsOf('polis.polis', made),
    ...eventsOf('projects.project', planned),
  ];
  await Bun.write(`${path}/events.json`, JSON.stringify(events));
  service = new LiveService(path, {
    people: [
      person({ uuid: ANNA, name: 'Анна', telegramId: 1 }),
      person({ uuid: BORIS, name: 'Борис', telegramId: 2 }),
      person({ uuid: VERA, name: 'Вера', telegramId: 3 }),
    ],
  });
});
afterEach(() => service.down());

const live = () => consumer({ url: service.url, app: 'shop' });

describe('записанное раньше длиннее предела', () => {
  it('читается всеми чтениями и историей', async () => {
    const app = live();

    const answers = JSON.stringify([
      expectOk(await app.polis({ polisId: POLIS })),
      expectOk(await app.polis({ name: companyName })),
      expectOk(await app.history(POLIS)),
      expectOk(await app.list()),
      expectOk(await app.project(PROJECT)),
      expectOk(await app.projects(POLIS)),
      expectOk(await app.history(PROJECT)),
    ]);

    expect(said.filter((text) => !answers.includes(text))).toEqual([]);
  });

  it('действие над такой компанией проходит, прежнее цело', async () => {
    const input = { polisId: POLIS, personId: VERA, voice: false };
    await service.act(ANNA, 'acceptMember', { ...input, basis: 'дизайн' });

    const answer = expectOk(await live().polis({ name: companyName }));
    expect(answer.name).toBe(companyName);
    expect(answer.members).toHaveLength(3);
  });
});

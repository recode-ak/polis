import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { expectOk, TEST_NOW, testUuid, useTempDir } from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { consumer } from './consumer.fixture';
import { LiveService } from './live-service.fixture';

// Предел длины стоит только во входе действий. Записанное раньше — без
// предела — читается из файлов всеми чтениями и историей, как лежит: что сейчас
// — из самого объекта, прошлое — из событий.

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

const stored = { createdAt: TEST_NOW, updatedAt: TEST_NOW, version: 1 };

/** Записи нумеруются по порядку, автор — Анна. */
const numbered = (records: readonly Said[]) =>
  records.map(
    (record, at): Said => ({ no: at + 1, at: TEST_NOW, by: ANNA, ...record }),
  );

/** Записи объекта — строками файла событий. */
const eventsOf = (group: string, objectId: string, records: readonly Said[]) =>
  records.map(({ kind, ...fields }) => {
    const uuid = crypto.randomUUID();
    return { uuid, objectId, event: `${group}.${kind}`, ...fields };
  });

/** Компания как сейчас и её записи: основание Бориса исправлено. */
const company = () => {
  companyName = long('имя компании');
  const [description, voicePath] = [long('описание'), long('путь к голосу')];
  const basis = long('прежнее основание');
  const since = TEST_NOW;
  const row = {
    ...{ uuid: POLIS, ...stored, name: companyName, formerNames: [] },
    description: { text: description, since },
    voicePath: { text: voicePath, since },
    leaderId: ANNA,
    members: [
      { personId: ANNA, since, voiceSince: since, organizerSince: since },
      { personId: BORIS, since },
    ],
    lastRecord: 5,
  };
  const records = numbered([
    { kind: 'registered', name: companyName, personId: ANNA },
    { kind: 'described', description, was: { description: null } },
    { kind: 'voicePath', voicePath, was: { voicePath: null } },
    { kind: 'accepted', personId: BORIS, voice: false, basis },
    {
      ...{ kind: 'wordsCorrected', record: 4, field: 'basis' },
      ...{ text: long('новое основание'), was: { text: basis } },
    },
  ]);
  return { row, events: eventsOf('polis.polis', POLIS, records) };
};

const stage = (label: string) => ({
  name: long(`имя стадии ${label}`),
  result: long(`будет готово ${label}`),
  check: long(`проверка ${label}`),
});

/** Проект как сейчас и его записи; приёмка первой стадии исправлена. */
const project = () => {
  const [at, by] = [TEST_NOW, ANNA];
  const created = {
    name: long('имя проекта'),
    result: long('результат'),
    customer: long('заказчик'),
  };
  const changed = {
    name: long('новое имя проекта'),
    result: long('новый результат'),
    customer: long('новый заказчик'),
  };
  const first = { stage: 1, ...stage('первой') };
  const edited = { stage: 1, ...stage('после правки') };
  const second = { stage: 2, ...stage('второй') };
  const partA = { stage: 3, splitFrom: 2, ...stage('части А') };
  const partB = { stage: 4, splitFrom: 2, ...stage('части Б') };
  const sent = { ready: long('что готово'), where: long('где') };
  const remark = long('что доделать');
  const accepted = {
    words: long('слова приёмки'),
    customer: long('заказчик на день приёмки'),
  };
  const words = long('новые слова');
  const why = {
    split: long('причина деления'),
    removed: long('причина снятия'),
    stopped: long('причина остановки'),
  };
  const due = '2027-06-01';
  const said = (text: string) => ({ text, at });
  const row = {
    ...{ uuid: PROJECT, ...stored, polisId: POLIS, managerId: ANNA },
    ...{ ...changed, formerNames: [created.name], resultChangedAt: at },
    ...{ dueMoves: 0, stageDueMoves: 0, addedAfterStart: 1, lastRecord: 18 },
    state: 'stopped',
    closed: { record: 18, by, at, reason: said(why.stopped) },
    stages: [
      {
        ...{ ...edited, state: 'accepted', changedAt: at },
        started: { by, at },
        returned: { record: 6, times: 1, by, at, words: said(remark) },
        submission: {
          ...{ record: 7, by, at },
          ...{ ready: said(sent.ready), where: said(sent.where) },
        },
        acceptance: {
          ...{ record: 8, by, at, basis: 'customer' },
          customer: accepted.customer,
          words: { ...said(words), previous: [said(accepted.words)] },
        },
      },
      { ...partA, state: 'next', due, firstDue: due },
    ],
    dropped: [
      {
        ...{ ...second, state: 'split', due, firstDue: due },
        ...{ record: 12, by, at, reason: said(why.split) },
      },
      {
        ...{ ...partB, state: 'removed', due, firstDue: due },
        ...{ record: 15, by, at, reason: said(why.removed) },
      },
    ],
  };
  const { stage: _, ...text } = first;
  const records = numbered([
    { kind: 'created', ...created, managerId: BORIS },
    { kind: 'stageAdded', ...first },
    {
      ...{ kind: 'stageChanged', ...edited },
      ...{ reason: long('причина правки стадии'), was: text },
    },
    { kind: 'stageStarted', stage: 1 },
    { kind: 'stageSubmitted', stage: 1, ...sent },
    { kind: 'stageReturned', stage: 1, words: remark },
    { kind: 'stageSubmitted', stage: 1, ...sent },
    { kind: 'stageAccepted', stage: 1, ...accepted },
    {
      ...{ kind: 'wordsCorrected', record: 8, field: 'words', text: words },
      was: { text: accepted.words },
    },
    { kind: 'stageAdded', ...second },
    {
      ...{ kind: 'stageDueMoved', stage: 2, due },
      ...{ reason: long('причина срока'), was: { due: null } },
    },
    { kind: 'stageSplit', stage: 2, reason: why.split },
    { kind: 'stageAdded', ...partA, due },
    { kind: 'stageAdded', ...partB, due },
    { kind: 'stageRemoved', stage: 4, reason: why.removed },
    {
      ...{ kind: 'changed', ...changed },
      ...{ reason: long('причина правки проекта'), was: created },
    },
    {
      ...{ kind: 'managerAssigned', managerId: ANNA },
      ...{ reason: long('причина смены'), was: { managerId: BORIS } },
    },
    { kind: 'stopped', reason: why.stopped },
  ]);
  return { row, events: eventsOf('projects.project', PROJECT, records) };
};

beforeEach(async () => {
  said = [];
  const { path } = dir();
  const [made, planned] = [company(), project()];
  await Bun.write(`${path}/polis.polis.json`, JSON.stringify([made.row]));
  await Bun.write(
    `${path}/projects.project.json`,
    JSON.stringify([planned.row]),
  );
  const events = [...made.events, ...planned.events];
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

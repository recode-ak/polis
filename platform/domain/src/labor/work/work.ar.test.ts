import { describe, expect, it } from 'bun:test';
import { expectOk, testUuid } from 'dmg-core/testing';
import { type CreateWork, WorkAr } from './work.ar';

const T0 = Date.UTC(2027, 0, 11, 9);
const MINUTE = 60_000;
const text = {
  topic: 'Вход на сайт',
  phrase: 'Войти снова можно',
  blocker: 'Ждём адрес',
  details: 'Искали, где терялся адрес',
};
const input: CreateWork = {
  uuid: testUuid('work'),
  sessionId: testUuid('session'),
  personId: testUuid('ann'),
  projectId: testUuid('project'),
  agent: 'claude-code',
  // Порядок ходов — не по концу: второй кончился раньше первого.
  turns: [
    { startedAt: T0, endedAt: T0 + 9 * MINUTE, reply: 'human' },
    { startedAt: T0 + MINUTE, endedAt: T0 + 2 * MINUTE },
  ],
  parsedAt: T0 + 30 * MINUTE,
  model: 'm-1',
  text,
  cut: [{ what: 'token', count: 1 }],
};
const create = (part: Partial<CreateWork> = {}) =>
  expectOk(WorkAr.create({ ...input, ...part }, T0 + 60 * MINUTE));

describe('WorkAr', () => {
  it('запись хранит всё, что отдали «Артефакты»', () => {
    expect(create().snapshot()).toEqual({
      ...input,
      version: 0,
      createdAt: T0 + 60 * MINUTE,
      updatedAt: T0 + 60 * MINUTE,
    });
  });

  it('в списке — от первого хода до самого позднего конца, без подробностей и ходов', () => {
    const { details: _, ...shown } = text;
    expect(create().summary()).toEqual({
      workId: input.uuid,
      personId: input.personId,
      agent: 'claude-code',
      startedAt: T0,
      endedAt: T0 + 9 * MINUTE,
      text: shown,
      cut: [{ what: 'token', count: 1 }],
      recordedAt: T0 + 60 * MINUTE,
    });
    expect(create({ text: undefined }).summary().text).toBeUndefined();
  });

  it('тема сравнивается, как имена; без текста — ни о чём', () => {
    expect(create().isAbout(' вход  НА сайт')).toBe(true);
    expect(create().isAbout('Вход')).toBe(false);
    expect(create({ text: undefined }).isAbout('')).toBe(false);
  });
});

import type { SessionArDef } from '@polis/domain/artifacts';
import { err, type StateOf } from 'dmg-core';
import { testUuid } from 'dmg-core/testing';
import type { LanguageModel } from './language-model';

/** Модель, которую в этом тесте не зовут. */
export const noModel: LanguageModel = {
  name: 'нет',
  askJson: async () => err('модели в этом тесте нет'),
};

const T0 = Date.UTC(2027, 0, 11, 9);

/** Сессия с одним разобранным, но не записанным куском `<имя>-work`. */
export const sessionRow = (name: string): StateOf<typeof SessionArDef> => ({
  uuid: testUuid(name),
  createdAt: T0,
  updatedAt: T0,
  version: 1,
  personId: testUuid('ann'),
  agent: 'claude-code',
  session: name,
  files: [{ file: `${name}.jsonl`, kept: 1, seen: { to: 1, at: T0 } }],
  turns: [
    {
      line: name,
      projectId: testUuid('project'),
      startedAt: T0,
      endedAt: T0,
      touched: true,
      answers: ['починил'],
      cut: [],
    },
  ],
  chunks: [
    {
      uuid: testUuid(`${name}-work`),
      projectId: testUuid('project'),
      turns: [`claude-code:${name}:${T0}`],
      parsed: {
        at: T0,
        model: 'm-1',
        text: { topic: 'Вход', phrase: 'Войти можно' },
      },
    },
  ],
});

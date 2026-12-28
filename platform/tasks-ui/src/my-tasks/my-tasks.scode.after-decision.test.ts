import { describe, expect, it } from 'bun:test';
import {
  ExternalAcceptStageUcDef,
  ExternalListPersonTasksUcDef,
} from '@polis/domain/projects/contract';
import { ok } from 'dmg-core';
import {
  appTask,
  down,
  GardenChat,
  inDecember,
  KIND,
  type Task,
} from '../tasks-ui.fixture';
import { MyTasksScreenDef } from './my-tasks.screen';

inDecember();

const [mint, dill] = [appTask('мята'), appTask('укроп')];
const GONE = 'Эта задача тебя больше не ждёт.';

/** Ждут «мята» и «укроп», человек пришёл по адресу. */
const start = async (address: ReturnType<typeof MyTasksScreenDef.at>) => {
  const chat = new GardenChat();
  chat.ucs.answer(ExternalListPersonTasksUcDef, ok([mint, dill]));
  await chat.open(address);
  return chat;
};

describe('решение по ссылке, в беседе', () => {
  describe.each([
    ['taskId', MyTasksScreenDef.at({ task: dill.taskId })],
    ['вид с ключом', MyTasksScreenDef.at({ kind: KIND, key: 'укроп' })],
  ])('%s', (_, address) => {
    const decide = async (left: readonly Task[]) => {
      const chat = await start(address);
      expect(chat.text()).toContain('Полей грядку «укроп»');
      chat.ucs.answer(ExternalAcceptStageUcDef, ok({}));
      chat.ucs.answer(ExternalListPersonTasksUcDef, ok([...left]));
      await chat.press('Полил');
      expect(chat.text()).toStartWith('Готово, «укроп» полита.');
      expect(chat.text()).not.toContain(GONE);
      return chat;
    };

    it('закрыта — показана следующая', async () => {
      expect((await decide([mint])).text()).toContain('Полей грядку «мята»');
    });

    it('закрыта, ждать нечего — пустое состояние', async () => {
      expect((await decide([])).text()).toContain('Ничего не ждёт.');
    });

    // Решение записано, задачу закроет приложение: держать на ней незачем.
    it('ещё ждёт — общий список с начала', async () => {
      const chat = await decide([mint, dill]);

      expect(chat.text()).toContain('Полей грядку «мята»');
      expect(chat.text()).toContain('1 из 2');
    });

    it('не вышло — остаёмся на ней', async () => {
      const chat = await start(address);
      chat.ucs.answer(ExternalAcceptStageUcDef, down());
      await chat.press('Полил');

      expect(chat.text()).toContain('Полей грядку «укроп»');
    });

    it('старая ссылка на решённую — сказано, что не ждёт', async () => {
      const chat = await start(address);
      chat.ucs.answer(ExternalListPersonTasksUcDef, ok([mint]));
      await chat.open(address);

      expect(chat.text()).toContain(GONE);
    });
  });
});

it('решил, листая список, — остаётся на той же странице', async () => {
  const chat = await start(MyTasksScreenDef.at({ page: 1 }));
  const thyme = appTask('чабрец');
  chat.ucs.answer(ExternalAcceptStageUcDef, ok({}));
  chat.ucs.answer(ExternalListPersonTasksUcDef, ok([mint, thyme]));
  await chat.press('Полил');

  expect(chat.text()).toStartWith('Готово, «укроп» полита.');
  expect(chat.text()).toContain('Полей грядку «чабрец»');
});

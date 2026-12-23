import { expect, it } from 'bun:test';
import {
  type Command,
  CoreErrors,
  err,
  GuestCaller,
  ok,
  type SerializedResult,
} from 'dmg-core';
import { TEST_NOW, testTrace } from 'dmg-core/testing';
import { PausedTransport } from './paused-transport';

// Пауза после сбоя на часах теста: отвечает подставной сервис, ждать нечего.

const HUNG = 5000;
const PAUSE = 10_000;
const guest = new GuestCaller();
const trace = testTrace();
const command: Command = { uc: 'getPolis', input: {} };

const silence = (): SerializedResult =>
  CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'polis' });
const refusal = (): SerializedResult =>
  err({ code: 'POLIS_NOT_FOUND', kind: 'not_found', payload: {} } as never);

/** Приложение, чей сервис отвечает по слову теста. */
function setup() {
  let now: number = TEST_NOW;
  const asked: ((answer: SerializedResult) => void)[] = [];
  const service = {
    send: () => new Promise<SerializedResult>((answer) => asked.push(answer)),
  };
  const transport = new PausedTransport(service, () => now);
  const send = () => transport.send('polis', command, guest, trace);
  const wait = (ms: number) => {
    now += ms;
  };
  /** Вопрос, на который сервис ответил через `ms`. */
  const after = async (ms: number, answer: SerializedResult) => {
    const res = send();
    wait(ms);
    asked.at(-1)?.(answer);
    return res;
  };
  return { send, wait, after, asked };
}

it('чтение дождалось срока — следующие 10 с отказ сразу, к сервису не идут', async () => {
  const { send, wait, after, asked } = setup();
  await after(HUNG, silence());

  expect(await send()).toEqual(silence());
  wait(PAUSE - 1);
  expect(await send()).toEqual(silence());
  expect(asked).toHaveLength(1);

  wait(1);
  void send();
  expect(asked).toHaveLength(2);
});

it.each([
  ['ответ', ok({})],
  ['отказ операции', refusal()],
])(
  'срок вышел — идёт одно, остальные ждут; %s снимает паузу',
  async (_, answer) => {
    const { send, wait, after, asked } = setup();
    await after(HUNG, silence());
    wait(PAUSE);

    const probe = send();
    expect(await send()).toEqual(silence());
    expect(asked).toHaveLength(2);
    // Долгий ответ — не сбой: polis сам ждёт людей до 3 с.
    wait(3000);
    asked[1]?.(answer);
    expect(await probe).toEqual(answer);

    void send();
    void send();
    expect(asked).toHaveLength(4);
  },
);

it('и та проба не дождалась — новые 10 с, считая от её отказа', async () => {
  const { send, wait, after, asked } = setup();
  await after(HUNG, silence());
  wait(PAUSE);
  await after(HUNG, silence());

  wait(PAUSE - 1);
  expect(await send()).toEqual(silence());
  expect(asked).toHaveLength(2);
});

it('быстрый отказ паузы не ставит, а стоявшую снимает; медленный — от секунды', async () => {
  const { send, wait, after, asked } = setup();
  await after(999, silence());
  await after(1000, silence());
  expect(asked).toHaveLength(2);
  expect(await send()).toEqual(silence());
  expect(asked).toHaveLength(2);

  wait(PAUSE);
  await after(0, silence());
  await after(0, ok({}));
  expect(asked).toHaveLength(4);
});

it('опоздавший отказ не ставит паузу поверх более нового ответа', async () => {
  const { send, wait, asked } = setup();
  const late = send();
  const fresh = send();
  asked[1]?.(ok({}));
  await fresh;
  wait(HUNG);
  asked[0]?.(silence());
  await late;

  void send();
  expect(asked).toHaveLength(3);
});

it('часы перевели назад — паузу это не продлевает', async () => {
  const { send, wait, after, asked } = setup();
  await after(HUNG, silence());
  wait(-HUNG);

  void send();
  expect(asked).toHaveLength(2);
});

import { describe, expect, it } from 'bun:test';
import type { DomainError, Result } from 'dmg-core';
import { expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';

// Событие — запись истории, но со своими именами полей и с тем, что было.

const LEADER = testUuid('nurbolat');
const VERA = testUuid('vera');
const OLEG = testUuid('oleg');
const T0 = Date.UTC(2026, 11, 23);
const T1 = Date.UTC(2027, 1, 1);

const create = (description?: string) => {
  const input = { uuid: testUuid('polis'), name: 'u7-dev', leaderId: LEADER };
  return expectOk(PolisAr.create({ ...input, description }, T0));
};

type Said = {
  readonly no: number;
  readonly was?: object;
  readonly name?: string;
  readonly description?: string;
  readonly voicePath?: string;
  readonly basis?: string;
};

/** Событие так, как его записала бы история: слова — под общим именем. */
const asRecord = (event: { name: string; payload: Said }) => {
  const {
    was: _,
    name,
    description,
    voicePath,
    basis,
    ...rest
  } = event.payload;
  const kind = event.name.replace('polis.polis.', '');
  return { kind, ...rest, text: name ?? description ?? voicePath ?? basis };
};

describe('PolisAr: события', () => {
  it('на каждую запись любого вида — одно событие с её содержанием', () => {
    const polis = create('Мастерская');
    const vera = { personId: VERA, basis: 'ведёт стадию' };
    const oleg = { personId: OLEG, basis: 'дизайн' };
    let at = T1;
    const act = (move: (at: number) => Result<void, DomainError>) => {
      at += 1;
      expectOk(move(at));
    };
    act((at) => polis.rename('u7', LEADER, at));
    act((at) => polis.describe('Приложения', LEADER, at));
    act((at) => polis.setVoicePath('Сдать стадию.', LEADER, at));
    act((at) => polis.accept({ ...vera, voice: false }, LEADER, at));
    act((at) => polis.accept({ ...oleg, voice: true }, LEADER, at));
    act((at) => polis.grantVoice(vera, LEADER, at));
    act((at) => polis.addOrganizer(vera, LEADER, at));
    act((at) => polis.addOrganizer(oleg, VERA, at));
    act((at) => polis.removeOrganizer(oleg, VERA, at));
    act((at) => polis.revokeVoice(oleg, VERA, at));
    act((at) => polis.changeLeader(vera, LEADER, at));
    act((at) => polis.exclude(oleg, VERA, at));
    act((at) => polis.leave(undefined, LEADER, at));

    const history = polis.history();
    const kinds = new Set(history.map(({ kind }) => kind));
    expect(kinds.size).toBe(12);
    const events: unknown[] = polis.pullEvents().map(asRecord);
    expect(events).toEqual([...history]);
  });

  it('имя, описание, путь к голосу: что было — прежняя редакция, не было — null', () => {
    const polis = create();
    polis.pullEvents();
    for (const [i, word] of ['раз', 'два', 'раз'].entries()) {
      expectOk(polis.rename(`имя ${word}`, LEADER, T1 + i));
      expectOk(polis.describe(`описание ${word}`, LEADER, T1 + i));
      expectOk(polis.setVoicePath(`путь ${word}`, LEADER, T1 + i));
    }

    const was = polis
      .pullEvents()
      .map(({ payload }) => 'was' in payload && payload.was);

    expect(was).toEqual([
      { name: 'u7-dev' },
      { description: null },
      { voicePath: null },
      { name: 'имя раз' },
      { description: 'описание раз' },
      { voicePath: 'путь раз' },
      { name: 'имя два' },
      { description: 'описание два' },
      { voicePath: 'путь два' },
    ]);
  });

  it('описание при регистрации — своё событие: раньше его не было', () => {
    expect(create('Мастерская').pullEvents()).toEqual([
      {
        name: 'polis.polis.registered',
        payload: {
          no: 1,
          at: T0,
          by: LEADER,
          name: 'u7-dev',
          personId: LEADER,
        },
      },
      {
        name: 'polis.polis.described',
        payload: {
          no: 2,
          at: T0,
          by: LEADER,
          description: 'Мастерская',
          was: { description: null },
        },
      },
    ]);
  });

  it('причина выхода в событии — та, что назвали', () => {
    const polis = create();
    const vera = { personId: VERA, voice: false, basis: 'ведёт стадию' };
    expectOk(polis.accept(vera, LEADER, T1));
    expectOk(polis.leave('переезд', VERA, T1));

    expect(polis.pullEvents().at(-1)).toEqual({
      name: 'polis.polis.left',
      payload: { no: 3, at: T1, by: VERA, personId: VERA, basis: 'переезд' },
    });
  });
});

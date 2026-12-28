import { describe, expect, it } from 'bun:test';
import { EventFile, type LoggedRecord } from '@polis/be-app';
import { testUuid } from 'dmg-core/testing';
import { checkRecords } from './check-records';

const [LEADER, POLIS, PROJECT] = ['leader', 'polis', 'project'].map(testUuid);
const said = { no: 1, at: 0, by: LEADER, name: 'u7' };
const registered = { ...said, personId: LEADER };
const created = { ...said, result: 'Есть', managerId: LEADER };

/** Проверить оба объекта; у проекта — своя запись. */
const check = (project: object | undefined) => {
  const rows = new Map([
    [POLIS, [{ object: 'polis', kind: 'registered', ...registered }]],
    [PROJECT, project ? [{ object: 'project', ...project }] : []],
  ]);
  const of = async (id: string) => (rows.get(id) ?? []) as LoggedRecord[];
  return checkRecords({ all: async () => ({ of }) }, [
    POLIS,
    PROJECT,
  ] as string[]);
};

describe('checkRecords', () => {
  it('записи всех объектов читаются — молчит', async () => {
    expect(await check({ kind: 'created', ...created })).toBeUndefined();
  });

  it('запись негодна: вид или поле — исключение называет её объект', async () => {
    for (const typo of [{ kind: 'create' }, { kind: 'created', result: 5 }]) {
      await expect(check({ ...created, ...typo })).rejects.toThrow(
        `events.json, объект ${PROJECT}: `,
      );
    }
  });

  it('файл читает один раз, сколько бы объектов ни было', async () => {
    const rows = [POLIS, PROJECT].map((objectId) => ({
      ...{ uuid: testUuid(`${objectId}-1`), objectId },
      ...{ event: 'polis.polis.registered', ...registered },
    }));
    let reads = 0;
    const file = new EventFile({
      read: async () => {
        reads += 1;
        return rows;
      },
      write: async () => {},
    });

    await checkRecords(file, [POLIS, PROJECT] as string[]);

    expect(reads).toBe(1);
  });

  it('файл не разобрать — исключение называет файл', async () => {
    const all = async () => JSON.parse('[{');
    await expect(checkRecords({ all }, [])).rejects.toThrow('events.json: ');
  });

  it('у объекта ни одной записи: события не вернули вместе с данными — исключение', async () => {
    await expect(check(undefined)).rejects.toThrow(
      `events.json, объект ${PROJECT}: ни одной записи`,
    );
  });
});

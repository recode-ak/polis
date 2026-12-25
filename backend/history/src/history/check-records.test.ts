import { describe, expect, it } from 'bun:test';
import type { LoggedRecord } from '@polis/be-app';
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
  return checkRecords({ of }, [POLIS, PROJECT] as string[]);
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

  it('у объекта ни одной записи: события не вернули вместе с данными — исключение', async () => {
    await expect(check(undefined)).rejects.toThrow(
      `events.json, объект ${PROJECT}: ни одной записи`,
    );
  });
});

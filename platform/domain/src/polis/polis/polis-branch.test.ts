import { describe, expect, it } from 'bun:test';
import { expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';
import type { PolisKind } from './polis.state';
import { PolisBranch } from './polis-branch';

const VERA = testUuid('vera');

/** Полис с днём `at`; родитель — по имени, нет — стоит сам. */
const polis = (name: string, at: number, kind?: PolisKind, inside = 'корень') =>
  expectOk(
    PolisAr.create(
      {
        ...{ uuid: testUuid(name), name, leaderId: VERA, basis: 'так решили' },
        place: kind && {
          kind,
          parent: { polisId: testUuid(inside), name: inside },
        },
      },
      VERA,
      at,
    ),
  );

// Порядок хранилища намеренно не по дню и не по ветви.
const branch = new PolisBranch([
  polis('отдел дочерней', 7, 'department', 'дочерняя'),
  polis('группа', 6, 'department', 'отдел'),
  polis('школа', 5, 'project'),
  polis('дочерняя', 4, 'company'),
  polis('отдел', 3, 'department'),
  polis('чужой отдел', 2, 'department', 'соседняя'),
  polis('соседняя', 1),
  polis('корень', 0),
]);

const inside = (name: string, nested = false) =>
  branch
    .inside(testUuid(name), nested)
    .map(({ name, members }) => [name, members?.length]);

describe('PolisBranch.inside', () => {
  it('вся ветвь: родитель раньше своих, соседи — по дню; через компанию не идёт, людей её нет', () => {
    expect(inside('корень')).toEqual([
      ['отдел', 1],
      ['группа', 1],
      ['дочерняя', undefined],
      ['школа', 1],
    ]);
  });

  it('с вложенными — и люди компании, и всё, что в ней', () => {
    expect(inside('корень', true)).toEqual([
      ['отдел', 1],
      ['группа', 1],
      ['дочерняя', 1],
      ['отдел дочерней', 1],
      ['школа', 1],
    ]);
  });

  it('у каждого — вид, прямой родитель и свои члены', () => {
    expect(branch.inside(testUuid('отдел'), false)).toEqual([
      {
        polisId: testUuid('группа'),
        name: 'группа',
        kind: 'department',
        parentId: testUuid('отдел'),
        ownerApp: undefined,
        members: [
          {
            ...{ personId: VERA, since: 6, voice: true },
            ...{ voiceSince: 6, organizerSince: 6 },
          },
        ],
      },
    ]);
  });

  it('спросили саму вложенную компанию — её ветвь видна и без «с вложенными»', () => {
    expect(inside('дочерняя')).toEqual([['отдел дочерней', 1]]);
  });

  it('внутри никого — пусто', () => {
    expect(inside('школа')).toEqual([]);
  });
});

import { describe, expect, it } from 'bun:test';
import { expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';
import type { PolisKind } from './polis.state';
import { PolisBranch } from './polis-branch';

const VERA = testUuid('vera');

/** Полис с днём `at`; родитель — по имени, нет — стоит сам. */
const polis = (
  name: string,
  at: number,
  kind?: PolisKind,
  inside = 'корень',
  ownerApp?: string,
) =>
  expectOk(
    PolisAr.create(
      {
        ...{ uuid: testUuid(name), name, leaderId: VERA, basis: 'так решили' },
        ownerApp,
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
  polis('группа', 6, 'project', 'отдел'),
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
        kind: 'project',
        parentId: testUuid('отдел'),
        ownerApp: undefined,
        closed: undefined,
        leaderId: VERA,
        members: [
          {
            ...{ personId: VERA, since: 6, voice: true },
            ...{ voiceSince: 6, organizerSince: 6 },
          },
        ],
      },
    ]);
  });

  it('хозяин — свой у каждого: и у компании без людей, и глубже; от родителя не переходит', () => {
    const owned = new PolisBranch([
      polis('корень', 0, undefined, undefined, 'polis'),
      polis('дочерняя', 1, 'company', 'корень', 'open-school'),
      polis('отдел', 2, 'department', 'корень', 'u7-dev'),
      polis('группа', 3, 'project', 'отдел'),
      polis('звено', 4, 'project', 'отдел', 'open-school'),
    ]);

    const said = owned.inside(testUuid('корень'), false);

    expect(said.map(({ name, ownerApp }) => [name, ownerApp])).toEqual([
      ['дочерняя', 'open-school'],
      ['отдел', 'u7-dev'],
      ['группа', undefined],
      ['звено', 'open-school'],
    ]);
  });

  it('закрытый — в той же ветви, с днём и основанием; и без людей', () => {
    const [root, inner] = [polis('корень', 0), polis('дочерняя', 1, 'company')];
    expectOk(inner.close('Проект «Заказ» выполнен', VERA, 5));
    const [seen] = new PolisBranch([root, inner]).inside(root.uuid, false);
    expect(seen).toMatchObject({
      name: 'дочерняя',
      closed: { at: 5, basis: 'Проект «Заказ» выполнен' },
    });
  });

  it('спросили саму вложенную компанию — её ветвь видна и без «с вложенными»', () => {
    expect(inside('дочерняя')).toEqual([['отдел дочерней', 1]]);
  });

  it('внутри никого — пусто', () => {
    expect(inside('школа')).toEqual([]);
  });
});

describe('PolisBranch.lists', () => {
  // Порядок хранилища и здесь не по дню.
  const kinds = [
    polis('корень', 0),
    polis('цех', 9, 'department'),
    polis('дочерняя', 8, 'company'),
    polis('школа', 7, 'project'),
    polis('бухгалтерия', 6, 'department'),
    polis('пекарня', 5, 'company'),
    polis('касса', 4, 'department', 'бухгалтерия'),
    polis('архив', 3, 'department', 'касса'),
    polis('отдел дочерней', 2, 'department', 'дочерняя'),
    polis('внучатая', 1, 'company', 'дочерняя'),
  ];
  const lists = (name: string, all = kinds) => {
    const parent = all.find(({ uuid }) => uuid === testUuid(name));
    if (!parent) throw new Error(`нет полиса «${name}»`);
    return new PolisBranch(all).lists(parent);
  };
  const seen = (name: string) => ({ polisId: testUuid(name), name });

  it('компания — подразделения и компании прямо в ней, по дню; проекта и тех, кто глубже, нет', () => {
    expect(lists('корень')).toStrictEqual({
      departments: [seen('бухгалтерия'), seen('цех')],
      companies: [seen('пекарня'), seen('дочерняя')],
    });
  });

  it('подразделение — только подразделения, поля companies нет', () => {
    expect(lists('бухгалтерия')).toStrictEqual({
      departments: [seen('касса')],
    });
    expect(lists('архив')).toStrictEqual({ departments: [] });
  });

  it('проект — ни одного списка', () => {
    expect(lists('школа')).toStrictEqual({});
  });

  it('компания без вложенных — списки пустые', () => {
    expect(lists('пекарня')).toStrictEqual({ departments: [], companies: [] });
  });

  it('имя — нынешнее', () => {
    const [root, inner] = [polis('корень', 0), polis('цех', 1, 'department')];
    expectOk(inner.rename('Мастерская', VERA, 2));
    expect(lists('корень', [inner, root]).departments).toEqual([
      { polisId: testUuid('цех'), name: 'Мастерская' },
    ]);
  });
});

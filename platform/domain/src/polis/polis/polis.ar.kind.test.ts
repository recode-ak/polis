import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';
import { said } from './polis.ar.fixture';
import type { PolisKind } from './polis.state';
import { PolisClosing } from './polis-closing';

// Полис меняет вид: проект — в подразделение или компанию, подразделение — в
// проект или компанию. Кто вправе — в «Проектах».

const LEADER = testUuid('nurbolat');
const VERA = testUuid('vera');
/** Переводит: в полисе не состоит. */
const GULNARA = testUuid('gulnara');
const T0 = Date.UTC(2027, 0, 10);
const T1 = Date.UTC(2027, 1, 3);
const TEAM = testUuid('team');
const basis = 'Школа работает дальше, без срока';

const company = () => {
  const input = { uuid: testUuid('company'), name: 'u7-dev', basis: 'код' };
  return expectOk(PolisAr.create({ ...input, leaderId: LEADER }, LEADER, T0));
};
const inside = (kind: PolisKind) => {
  const place = { kind, parent: { polisId: company().uuid, name: 'u7-dev' } };
  const input = { uuid: TEAM, name: 'U7 School', leaderId: LEADER, place };
  const polis = expectOk(
    PolisAr.create({ ...input, basis: 'учим' }, LEADER, T0),
  );
  expectOk(
    polis.accept({ personId: VERA, voice: true, basis: 'код' }, LEADER, T0),
  );
  expectOk(polis.openEnrollment(LEADER, T0));
  polis.pullEvents();
  return polis;
};

describe('PolisAr.changeKind', () => {
  it.each([
    ['project', 'department'],
    ['project', 'company'],
    ['department', 'company'],
    ['department', 'project'],
  ] as const)('%s → %s: новый вид, прочее как было', (from, kind) => {
    const polis = inside(from);
    const { version: _, updatedAt: __, ...before } = polis.snapshot();

    const change = { kind, basis, parent: company(), inside: [] };
    expectOk(polis.changeKind(change, GULNARA, T1));

    expect(polis.kind).toBe(kind);
    expect(polis.snapshot()).toMatchObject({ ...before, kind, lastRecord: 4 });
    expect(said(polis)).toEqual([
      {
        ...{ kind: 'kindChanged', no: 4, at: T1, by: GULNARA },
        ...{ polisKind: kind, basis, was: { polisKind: from } },
      },
    ]);
  });

  it.each([
    ['project', 'project', 'company', 'POLIS_KIND_SAME'],
    ['company', 'company', 'company', 'POLIS_KIND_SAME'],
    ['company', 'department', 'company', 'POLIS_KIND_FINAL'],
    ['company', 'project', 'company', 'POLIS_KIND_FINAL'],
    ['project', 'department', 'project', 'POLIS_PLACE_FORBIDDEN'],
    ['project', 'company', 'project', 'POLIS_PLACE_FORBIDDEN'],
    ['project', 'company', 'department', 'POLIS_PLACE_FORBIDDEN'],
    ['department', 'company', 'department', 'POLIS_PLACE_FORBIDDEN'],
  ] as const)(
    '%s → %s внутри %s — %s, ничего не меняется',
    (from, kind, parent, code) => {
      const polis = inside(from);
      const before = polis.snapshot();

      const change = { kind, basis, parent: inside(parent), inside: [] };
      expectErr(polis.changeKind(change, GULNARA, T1), code);

      expect(polis.snapshot()).toEqual(before);
      expect(said(polis)).toEqual([]);
    },
  );

  it('внутри стоят подразделения — проектом не стать: отказ называет их, и закрытое', () => {
    const polis = inside('department');
    const before = polis.snapshot();
    const [office, stream, old] = [
      { polisId: testUuid('office'), name: 'Методисты', kind: 'department' },
      { polisId: testUuid('stream'), name: 'Поток', kind: 'project' },
      { polisId: testUuid('old'), name: 'Приём', kind: 'department' },
    ] as const;
    const place = { parent: company(), inside: [office, stream, old] };

    const change = { kind: 'project', basis, ...place } as const;
    const res = polis.changeKind(change, GULNARA, T1);

    expect(expectErr(res, 'POLIS_INSIDE_FORBIDDEN').payload).toEqual({
      polises: [
        { polisId: office.polisId, name: 'Методисты' },
        { polisId: old.polisId, name: 'Приём' },
      ],
    });
    expect(polis.snapshot()).toEqual(before);
    expect(said(polis)).toEqual([]);

    expectOk(polis.changeKind({ ...change, inside: [stream] }, GULNARA, T1));
    expect(polis.takesInside('department')).toBe(false);
  });

  it('компании внутри мешают не меньше: подходит ли, говорит таблица мест', () => {
    const shop = {
      polisId: testUuid('shop'),
      name: 'Касса',
      kind: 'company',
    } as const;
    const place = { parent: company(), inside: [shop] };
    const change = { kind: 'project', basis, ...place } as const;
    const res = inside('department').changeKind(change, GULNARA, T1);
    expectErr(res, 'POLIS_INSIDE_FORBIDDEN');
  });

  it('закрытый — POLIS_CLOSED, и раньше прочих отказов', () => {
    const polis = inside('project');
    const closing = new PolisClosing(polis, company());
    expectOk(closing.run('Проект выполнен', LEADER, T0));
    for (const kind of ['project', 'company'] as const) {
      const change = { kind, basis, parent: inside('project'), inside: [] };
      expectErr(polis.changeKind(change, GULNARA, T1), 'POLIS_CLOSED');
    }
  });

  it('стал подразделением — берёт внутрь подразделение, компанией — и компанию', () => {
    const polis = inside('project');
    expect(polis.takesInside('department')).toBe(false);

    const parent = company();
    const change = { basis, parent, inside: [] };
    expectOk(polis.changeKind({ ...change, kind: 'department' }, LEADER, T1));
    expect(polis.takesInside('department')).toBe(true);
    expect(polis.takesInside('company')).toBe(false);

    expectOk(polis.changeKind({ ...change, kind: 'company' }, LEADER, T1));
    expect(polis.takesInside('company')).toBe(true);
  });

  it('слова исправляет автор: вид прежний, исправление — отдельной записью', () => {
    const polis = inside('project');
    const place = { parent: company(), inside: [] };
    const change = { kind: 'department', basis, ...place } as const;
    expectOk(polis.changeKind(change, GULNARA, T1));
    polis.pullEvents();

    const words = { record: 4, was: basis, basis: 'Школа — часть u7-dev' };
    expectOk(polis.correctBasis(words, GULNARA, T1));

    expect(polis.kind).toBe('department');
    expect(said(polis)).toMatchObject([
      { kind: 'wordsCorrected', record: 4, was: { text: basis } },
    ]);
  });
});

import { describe, expect, it } from 'bun:test';
import { expectOk, testUuid } from 'dmg-core/testing';
import * as v from 'valibot';
import { NearestMark } from './nearest-mark';
import { ReportingMarkAr } from './reporting-mark.ar';
import { type ReportingMark, ReportingMarkState } from './reporting-mark.state';

const ANNA = testUuid('anna');
const record = (uuid: string, mark: ReportingMark | null = 'auto') =>
  expectOk(
    ReportingMarkAr.create(
      { uuid, mark: mark ?? undefined },
      { app: 'school' },
      1,
    ),
  );

describe('ReportingMarkAr', () => {
  it('поставил человек поверх приложения — прежнего не осталось; снята — без метки', () => {
    const id = testUuid('goal');
    const ar = record(id);
    expect(ar.said).toEqual({ by: undefined, app: 'school', at: 1 });
    expectOk(ar.set('sensitive', ANNA, 2));
    expect([ar.mark, ar.said]).toEqual([
      'sensitive',
      { by: ANNA, app: undefined, at: 2 },
    ]);
    expectOk(ar.set(undefined, ANNA, 3));
    expect(ar.mark).toBeUndefined();
    const stored = JSON.parse(JSON.stringify(ar.snapshot()));
    const again = ReportingMarkAr.restore(v.parse(ReportingMarkState, stored));
    expect(again.said).toEqual({ by: ANNA, app: undefined, at: 3 });
    expect(JSON.stringify(stored)).not.toContain('school');
  });
});

const [CO, SITE, NESTED, FLOW] = [
  testUuid('co'),
  testUuid('site'),
  testUuid('nested'),
  testUuid('flow'),
];
const [SITE_DEAL, PAY, REFUND] = [
  testUuid('site-deal'),
  testUuid('pay'),
  testUuid('refund'),
];

describe('NearestMark', () => {
  // Компания → проект → цель → вложенная цель; в проекте — компания с потоком.
  const polises = [
    { polisId: CO },
    { polisId: SITE, parentId: CO },
    { polisId: NESTED, parentId: SITE },
    { polisId: FLOW, parentId: NESTED },
  ];
  const deals = [
    { projectId: SITE_DEAL, polisId: SITE, ownPolisId: SITE },
    { projectId: PAY, polisId: SITE },
    { projectId: REFUND, polisId: SITE, goalId: PAY },
  ];
  const refund = { polisId: SITE, goalId: REFUND };
  const pay = { polisId: SITE, goalId: PAY };
  const nearest = (...marks: ReportingMarkAr[]) =>
    new NearestMark(polises, deals, marks);

  it('не помечено — ничего; соседнее и внутреннее место не помечено', () => {
    expect(nearest().of(refund)).toBeUndefined();
    expect(nearest(record(REFUND)).of(pay)).toBeUndefined();
  });

  it('О84: своя ближе внешней; сняли свою — внешняя, и место её', () => {
    const outer = record(SITE, 'sensitive');
    const own = nearest(outer, record(REFUND));
    expect(own.of(refund)?.record.mark).toBe('auto');
    expect(own.isHere(refund)).toBe(true);
    const gone = nearest(outer, record(REFUND, null));
    expect(gone.of(refund)?.at).toEqual({ polisId: SITE });
    expect(gone.of(refund)?.record.mark).toBe('sensitive');
    expect([gone.isHere(refund), gone.isHere({ polisId: SITE })]).toEqual([
      false,
      true,
    ]);
  });

  it('О84: внешняя цель — раньше полиса; метка над вложенной компанией действует и в ней', () => {
    const marks = nearest(record(PAY), record(CO, 'sensitive'));
    expect(marks.of(refund)?.at).toEqual(pay);
    expect(marks.of({ polisId: FLOW })?.at).toEqual({ polisId: CO });
  });

  it('три уровня: метка верхней цели — и на самой нижней; верхняя стала проектом — метка его', () => {
    const [leaf, own] = [testUuid('leaf'), testUuid('own')];
    const place = { polisId: SITE, goalId: leaf };
    const all = [...deals, { ...place, projectId: leaf, goalId: REFUND }];
    const marked = [record(PAY), record(SITE, 'sensitive')];
    expect(new NearestMark(polises, all, marked).of(place)?.at).toEqual(pay);
    // Вложенная осталась, где стояла, а внешняя над ней — уже полис.
    const became = all.map((deal) =>
      deal.projectId === PAY
        ? { projectId: PAY, polisId: own, ownPolisId: own }
        : deal,
    );
    const grown = [...polises, { polisId: own, parentId: SITE }];
    const moved = (...marks: ReportingMarkAr[]) =>
      new NearestMark(grown, became, marks).of(place)?.at;
    expect(moved(...marked)).toEqual({ polisId: own });
    expect(moved(record(own), record(SITE))).toEqual({ polisId: own });
    expect(moved(record(SITE))).toEqual({ polisId: SITE });
  });

  it('О85: цель стала проектом — её метка на полисе; сняли с полиса — снята', () => {
    const goal = record(SITE_DEAL);
    const [polis, deal] = [
      { polisId: SITE },
      { polisId: SITE, goalId: SITE_DEAL },
    ];
    expect(nearest(goal).of(polis)?.at).toEqual(polis);
    expect(nearest(goal).of(deal)?.at).toEqual(polis);
    expect(nearest(goal).isHere(polis)).toBe(true);
    const gone = nearest(goal, record(SITE, null));
    expect(gone.of(polis)).toBeUndefined();
  });
});

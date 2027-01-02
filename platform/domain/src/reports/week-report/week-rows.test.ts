import { describe, expect, it } from 'bun:test';
import { briefOf, InsidePlaces, weekRows } from './week-rows';

const polises = [
  { polisId: 'company' },
  { polisId: 'team', parentId: 'company' },
  { polisId: 'site', parentId: 'team' },
  { polisId: 'shop', parentId: 'site' },
];
const deals = [
  { projectId: 'site-deal', polisId: 'site', ownPolisId: 'site' },
  { projectId: 'pay', polisId: 'site' },
  { projectId: 'refund', polisId: 'company', goalId: 'pay' },
  { projectId: 'old', polisId: 'company', goalId: 'site-deal' },
  { projectId: 'office', polisId: 'company' },
  { projectId: 'away', polisId: 'elsewhere' },
  { projectId: 'came', polisId: 'team' },
  { projectId: 'left', polisId: 'elsewhere', ownPolisId: 'elsewhere' },
];
const places = new InsidePlaces(polises, deals);
const ids = (polisId: string, goalId?: string, now = false) =>
  places[now ? 'lineNow' : 'lineOf']({ polisId, goalId })?.map(
    (place) => place.goalId ?? place.polisId,
  );

describe('InsidePlaces', () => {
  it('место и всё над ним, ближнее первым, до самого полиса и без него', () => {
    expect(ids('company')).toEqual([]);
    expect(ids('shop')).toEqual(['shop', 'site', 'team']);
    expect(ids('site', 'refund')).toEqual(['refund', 'pay', 'site', 'team']);
    expect(ids('company', 'office')).toEqual(['office']);
  });

  it('О141: цель стала проектом — место его, и у вложенных, что остались над ним', () => {
    expect(ids('company', 'site-deal')).toEqual(['site', 'team']);
    expect(ids('elsewhere', 'site-deal')).toEqual(['site', 'team']);
    expect(ids('company', 'old')).toEqual(['old', 'site', 'team']);
  });

  it('стояла внутри и ушла — прямо там, где записали; снаружи — нигде', () => {
    expect(ids('team', 'away')).toEqual(['away', 'team']);
    expect(ids('elsewhere', 'away')).toBeUndefined();
    expect(ids('elsewhere', 'came')).toBeUndefined();
    expect(ids('team', 'left')).toEqual(['left', 'team']);
    expect(ids('team', 'unknown')).toEqual(['unknown', 'team']);
  });

  it('lineNow: записали снаружи, а цель теперь внутри — там, где она сейчас', () => {
    expect(ids('elsewhere', 'came', true)).toEqual(['came', 'team']);
    expect(ids('elsewhere', 'refund', true)).toEqual([
      ...['refund', 'pay', 'site', 'team'],
    ]);
    expect(ids('team', 'came', true)).toEqual(['came', 'team']);
    expect(ids('elsewhere', 'away', true)).toBeUndefined();
    expect(ids('elsewhere', undefined, true)).toBeUndefined();
  });
});

const week = (polisId: string, goalId?: string, said: object = {}) => ({
  ...{ polisId, goalId, id: `${goalId ?? polisId}` },
  ...said,
});
const nameOf = ({ polisId, goalId }: { polisId: string; goalId?: string }) =>
  goalId ?? polisId;
/** Строки прежней недели, собранной словами. */
const rows = (weeks: readonly ReturnType<typeof week>[]) =>
  weekRows(weeks, places, nameOf as never, false);
const shown = (...weeks: ReturnType<typeof week>[]) =>
  rows(weeks).rows.map(({ place }) => place.goalId ?? place.polisId);

describe('weekRows', () => {
  it('О154: самое верхнее место с отчётом; о самом полисе строки нет', () => {
    expect(
      shown(
        ...[week('company'), week('shop'), week('site'), week('site', 'pay')],
        ...[week('company', 'office')],
      ),
    ).toEqual(['office', 'site']);
    expect(shown(week('shop'), week('site', 'refund'))).toEqual([
      ...['refund', 'shop'],
    ]);
  });

  it('О159: прислали о подразделении — оно и строка, внутрь не идём', () => {
    expect(shown(week('team'), week('site'))).toEqual(['team']);
  });

  it('об одном месте — первый по порядку; ставшая проектом и он — одно место', () => {
    const second = { ...week('company', 'site-deal'), id: 'second' };
    const { rows: found } = rows([week('site'), second]);
    expect(found).toEqual([{ place: { polisId: 'site' }, week: week('site') }]);
  });

  it('О158: живая помеха, срок, имя; «возможно, снятая» не поднимает', () => {
    const live = { blockers: [{ maybeCleared: undefined }] };
    const cleared = { blockers: [{ maybeCleared: { day: '2027-01-08' } }] };
    const due = (due: string) => ({ standing: { due } });
    expect(
      shown(
        week('company', 'б'),
        week('company', 'а', cleared),
        week('company', 'позже', due('2027-03-01')),
        week('company', 'раньше', due('2027-02-01')),
        week('company', 'мешает', { ...live, ...due('2027-09-01') }),
        week('company', 'мешает раньше', { ...live, ...due('2027-08-01') }),
      ),
    ).toEqual(['мешает раньше', 'мешает', 'раньше', 'позже', 'а', 'б']);
  });

  it('О158: срок и помехи равны — по имени, в каком бы порядке ни пришли', () => {
    const weeks = ['в', 'а', 'г', 'б'].map((name) => week('company', name));
    expect(shown(...weeks)).toEqual(['а', 'б', 'в', 'г']);
    expect(shown(...weeks.toReversed())).toEqual(['а', 'б', 'в', 'г']);
  });

  it('О158: тридцать строк, остальные числом; под строкой — и непоместившиеся', () => {
    const many = Array.from({ length: 35 }, (_, no) =>
      week('company', `цель ${String(no).padStart(2, '0')}`),
    );
    const { rows: found, more, isUnder } = rows(many);
    expect(found).toHaveLength(30);
    expect(more).toBe(5);
    const line = (polisId: string, goalId?: string) =>
      isUnder(places.lineOf({ polisId, goalId }));
    expect(line('company', 'цель 34')).toBe(true);
    expect(line('company')).toBe(false);
    expect(line('company', 'office')).toBe(false);
    expect(isUnder(undefined)).toBe(false);
    expect(
      rows([week('site')]).isUnder(places.lineOf({ polisId: 'shop' })),
    ).toBe(true);
  });
});

describe('weekRows: под строкой ли запись', () => {
  it('цель с отчётом ушла из-под строки — запись на новом месте мимо строк', () => {
    const { rows: found, isUnder } = rows([
      ...[week('site'), week('site', 'office')],
    ]);
    expect(found).toHaveLength(1);
    const line = (polisId: string) =>
      isUnder(places.lineOf({ polisId, goalId: 'office' }));
    expect([line('site'), line('company')]).toEqual([true, false]);
  });
});

describe('weekRows: собранное из дел', () => {
  const rows = (weeks: readonly ReturnType<typeof week>[]) =>
    weekRows(weeks, places, nameOf as never, true);
  const shown = (...weeks: ReturnType<typeof week>[]) =>
    rows(weeks).rows.map(({ place }) => place.goalId ?? place.polisId);
  const started = { step: 'started', at: 1 } as const;
  const deeds = (polisId: string, goalId?: string, said: object = {}) =>
    week(polisId, goalId, { deeds: { goalsTotal: 0, ...said } });
  const under = (weeks: ReturnType<typeof week>[], ...at: [string, string?]) =>
    rows(weeks).isUnder(places.lineOf({ polisId: at[0], goalId: at[1] }));

  it('проект в проекте — своей строкой, цель — в строке своего проекта', () => {
    const goals = [deeds('site', 'pay'), deeds('company', 'old')];
    expect(shown(deeds('site'), deeds('shop'), ...goals)).toEqual([
      ...['shop', 'site'],
    ]);
  });

  it('рядом с рассказом: проект внутри рассказанного — тоже своей строкой', () => {
    expect(shown(week('site'), deeds('shop'))).toEqual(['shop', 'site']);
    expect(shown(deeds('site'), week('shop'))).toEqual(['shop', 'site']);
    expect(shown(week('team'), deeds('site'))).toEqual(['site', 'team']);
  });

  it('рассказ внутри рассказанного — своей строкой; цель прямо в нём — нет', () => {
    expect(shown(week('team'), week('site'))).toEqual(['site', 'team']);
    expect(shown(week('site'), week('shop'))).toEqual(['shop', 'site']);
    const all = [week('team'), week('site'), week('shop')];
    expect(shown(...all)).toEqual(['shop', 'site', 'team']);
    expect(shown(week('team'), week('team', 'came'))).toEqual(['team']);
  });

  it('рассказ говорит об одном своём полисе: запись проекта внутри — мимо', () => {
    expect(under([week('team')], 'team', 'came')).toBe(true);
    expect(under([week('team')], 'site')).toBe(false);
    expect(under([week('site')], 'shop')).toBe(false);
  });

  it('запись — под строкой своего полиса; чужого проекта внутри — мимо', () => {
    const site = [deeds('site')];
    expect(under(site, 'site')).toBe(true);
    expect(under(site, 'site', 'refund')).toBe(true);
    expect(under(site, 'company', 'old')).toBe(true);
    expect(under(site, 'shop')).toBe(false);
    expect(under([deeds('company', 'pay')], 'company', 'refund')).toBe(true);
  });

  it('живая помеха, срок; последними — цели, закрытые раньше, и рассказанные', () => {
    const due = { standing: { due: '2027-02-01' } };
    const earlier = { state: { ...started, earlier: true } };
    const stuck = { deeds: { blockers: [{ text: 'Нет ключа' }] } };
    expect(
      shown(
        week('company', 'закрытая', { ...due, deeds: earlier }),
        week('company', 'закрытая, рассказ', { ...due, ...earlier }),
        ...[deeds('company', 'без срока'), week('company', 'скоро', due)],
        week('company', 'стоит', stuck),
      ),
    ).toEqual([
      ...['стоит', 'скоро', 'без срока', 'закрытая', 'закрытая, рассказ'],
    ]);
  });

  it('счёт — по всем строкам, и непоместившимся; у прежних его нет', () => {
    const many = Array.from({ length: 35 }, (_, no) =>
      deeds('company', `цель ${no}`, { state: started }),
    );
    const nested = { goalsTotal: 2, steps: { next: 2 }, state: started };
    const outer = deeds('company', 'внешняя', nested);
    const told = week('company', 'рассказ', { state: started });
    expect(rows([...many, outer, told]).steps).toEqual({
      ...{ started: 36, next: 2 },
    });
    expect(rows([week('site'), week('company', 'office')]).steps).toBe(
      undefined,
    );
  });
});

describe('briefOf', () => {
  const sentence = 'Сделали. ';
  it('О157: одно предложение — всё; длинный — целыми предложениями', () => {
    expect(briefOf({ text: 'Сдали макет.', made: 'app' })).toBe('Сдали макет.');
    const first = `${'а'.repeat(120)}.`;
    const text = `${first} ${sentence}${'Б'.repeat(120)}.`;
    expect(briefOf({ text, made: 'model' })).toBe(`${first} Сделали.`);
  });

  it('О157: первое длиннее двухсот — по слову, с многоточием', () => {
    const brief = briefOf({ text: 'слово '.repeat(50), made: 'app' });
    expect([...brief].length).toBeLessThanOrEqual(200);
    expect(brief).toEndWith('слово…');
  });

  it('О157: ровно двести — целиком, на знак длиннее — короче', () => {
    const text = `${'а'.repeat(99)}. ${'Б'.repeat(98)}.`;
    expect(briefOf({ text, made: 'app' })).toBe(text);
    const longer = `${'а'.repeat(99)}. ${'Б'.repeat(99)}.`;
    expect(briefOf({ text: longer, made: 'app' })).toBe(`${'а'.repeat(99)}.`);
  });

  it('О157: у перечня — первая строка', () => {
    const text = '10 января: сдали макет\n9 января: начали';
    expect(briefOf({ text, made: 'list' })).toBe('10 января: сдали макет');
    expect(briefOf({ text, made: 'app' })).toContain('9 января');
  });
});

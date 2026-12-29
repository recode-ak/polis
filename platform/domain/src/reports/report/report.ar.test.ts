import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { type CreateReport, ReportAr } from './report.ar';
import {
  ANNA,
  about,
  bySchool,
  GOAL,
  OLEG,
  POLIS,
  REPORT,
  SCHOOL,
  summary,
  T0,
  T1,
  T2,
  T3,
  VERA,
} from './report.fixture';

const wordsOf = (report: ReportAr) => report.snapshot().words;

describe('ReportAr.create', () => {
  it('приложение: место, день, чей труд, слова и миг записи; человека-автора нет', () => {
    const report = bySchool();
    const { uuid, polisId, goalId, day, personId, app, at, words, ...rest } =
      report.snapshot();
    expect({ uuid, polisId, goalId, day, personId, app, at, words }).toEqual({
      ...{ uuid: REPORT, polisId: POLIS, goalId: GOAL, day: '2027-01-09' },
      ...{ personId: VERA, app: SCHOOL.app, at: T0 },
      words: { text: 'Сдала макет', at: T0 },
    });
    expect(rest).toEqual({ createdAt: T0, updatedAt: T0, version: 0 });
    expect(report.pullEvents()).toEqual([]);
  });

  it('человек — by; общий отчёт хранит строки в присланном порядке', () => {
    const mine = expectOk(ReportAr.create(about, VERA, T0)).snapshot();
    expect(mine.by).toBe(VERA);
    expect(mine).not.toHaveProperty('app');
    const { people } = summary;
    expect(wordsOf(bySchool(summary))).toEqual({
      text: 'Поток',
      people,
      at: T0,
    });
  });
});

describe('ReportAr.ensureSame: повтор', () => {
  const [line, other] = [
    { personId: VERA, text: 'Макет' },
    { personId: OLEG, text: 'Вёрстка' },
  ];
  const repeat = (report: ReportAr, said: CreateReport, by = SCHOOL) =>
    report.ensureSame(said, by);

  it('всё то же — повтор, и у общего со строками', () => {
    expectOk(repeat(bySchool(), about));
    expectOk(repeat(bySchool(summary), structuredClone(summary)));
    expectOk(
      expectOk(ReportAr.create(about, VERA, T0)).ensureSame(about, VERA),
    );
  });

  it.each<[string, Partial<CreateReport>]>([
    ['полис', { polisId: testUuid('other') }],
    ['цель', { goalId: testUuid('other') }],
    ['цель не названа', { goalId: undefined }],
    ['день', { day: '2027-01-08' }],
    ['человек', { personId: OLEG }],
    ['человек не назван', { personId: undefined }],
    ['текст', { text: 'Сдала' }],
  ])('другое — %s: REPORT_ID_TAKEN', (_, part) => {
    const res = repeat(bySchool(), { ...about, ...part });
    expect(expectErr(res, 'REPORT_ID_TAKEN').payload).toEqual({
      reportId: REPORT,
    });
  });

  it.each<[string, CreateReport['people']]>([
    ['строк нет', undefined],
    ['одной нет', [line]],
    ['лишняя', [line, other, { personId: ANNA, text: 'Тесты' }]],
    ['другой порядок', [other, line]],
    ['другой человек', [line, { ...other, personId: ANNA }]],
    ['другой текст', [line, { ...other, text: 'Тесты' }]],
  ])('другие строки — %s: REPORT_ID_TAKEN', (_, people) => {
    const res = repeat(bySchool(summary), { ...summary, people });
    expectErr(res, 'REPORT_ID_TAKEN');
  });

  it('О94: те же минуты — повтор; другие, без них и появившиеся — REPORT_ID_TAKEN', () => {
    const timed = { ...summary, minutes: 90 };
    expectOk(repeat(bySchool(timed), { ...timed }));
    for (const said of [{ ...timed, minutes: 91 }, summary]) {
      expectErr(repeat(bySchool(timed), said), 'REPORT_ID_TAKEN');
    }
    expectErr(repeat(bySchool(summary), timed), 'REPORT_ID_TAKEN');
  });

  it('записал другой — человек или приложение: REPORT_ID_TAKEN', () => {
    const other = { app: 'u7-dev' };
    expectErr(bySchool().ensureSame(about, other), 'REPORT_ID_TAKEN');
    expectErr(bySchool().ensureSame(about, VERA), 'REPORT_ID_TAKEN');
  });

  it('после правки: нынешние слова — повтор, прежние — уже другое', () => {
    const report = bySchool();
    expectOk(report.revise({ text: 'Макет приняли' }, T1));
    expectOk(repeat(report, { ...about, text: 'Макет приняли' }));
    expectErr(repeat(report, about), 'REPORT_ID_TAKEN');
  });

  it('стёртый — REPORT_ERASED', () => {
    const report = bySchool();
    expectOk(report.erase(T1));
    expectErr(repeat(report, about), 'REPORT_ERASED');
  });
});

describe('ReportAr.revise', () => {
  it('две правки — прежние редакции по порядку, со строками; миг записи прежний', () => {
    const report = bySchool(summary);
    const people = [{ personId: OLEG, text: 'Вёрстка и тесты' }];
    expectOk(report.revise({ text: 'Поток', people }, T1));
    expectOk(report.revise({ text: 'Поток закрыт', people }, T2));

    expect(wordsOf(report)).toEqual({
      ...{ text: 'Поток закрыт', people, at: T2 },
      previous: [
        { text: 'Поток', people: summary.people, at: T0 },
        { text: 'Поток', people, at: T1 },
      ],
    });
    expect(report.snapshot().at).toBe(T0);
    expect(report.pullEvents()).toEqual([]);
  });

  it('без people — строк больше нет, прежние видны', () => {
    const report = bySchool(summary);
    expectOk(report.revise({ text: 'Поток' }, T1));
    expect(wordsOf(report)).toStrictEqual({
      ...{ text: 'Поток', at: T1 },
      previous: [{ text: 'Поток', people: summary.people, at: T0 }],
    });
  });

  it('те же слова, и со строками — REPORT_NOTHING_CHANGED, отчёт прежний', () => {
    const all: CreateReport[] = [about, summary];
    for (const { text, people, ...place } of all) {
      const report = bySchool({ ...place, text, people });
      const before = report.snapshot();
      const res = report.revise({ text, people }, T1);
      expectErr(res, 'REPORT_NOTHING_CHANGED');
      expect(report.snapshot()).toEqual(before);
    }
  });

  it('О95: добавили минуты к тем же словам, потом не назвали — прежние редакции целы', () => {
    const { text, people } = summary;
    const report = bySchool(summary);
    expectOk(report.revise({ text, people, minutes: 90 }, T1));
    expectOk(report.revise({ text, people }, T2));
    expect(wordsOf(report)).toStrictEqual({
      ...{ text, people, at: T2 },
      previous: [
        { text, people, at: T0 },
        { text, people, minutes: 90, at: T1 },
      ],
    });
    expectOk(report.erase(T3));
    expect(JSON.stringify(report.snapshot())).not.toContain('minutes');
  });

  it('те же слова и минуты — REPORT_NOTHING_CHANGED', () => {
    const report = bySchool({ ...summary, minutes: 90 });
    const { text, people } = summary;
    const res = report.revise({ text, people, minutes: 90 }, T1);
    expectErr(res, 'REPORT_NOTHING_CHANGED');
  });

  it('О110: о человеке — 1440 к тем же словам можно, прежняя редакция без минут', () => {
    const report = bySchool();
    const { text } = about;
    expectOk(report.revise({ text, minutes: 1440 }, T1));
    expect(wordsOf(report)).toStrictEqual({
      ...{ text, minutes: 1440, at: T1 },
      previous: [{ text, at: T0 }],
    });
    expectOk(report.ensureSame({ ...about, minutes: 1440 }, SCHOOL));
    expectErr(report.ensureSame(about, SCHOOL), 'REPORT_ID_TAKEN');
  });

  it('О110: о человеке 1441 — REPORT_OVER_DAY, отчёт прежний; у общего — можно', () => {
    const report = bySchool();
    const before = report.snapshot();
    const res = report.revise({ text: 'Макет', minutes: 1441 }, T1);
    expectErr(res, 'REPORT_OVER_DAY');
    expect(report.snapshot()).toEqual(before);
    const { text, people } = summary;
    expectOk(bySchool(summary).revise({ text, people, minutes: 1441 }, T1));
  });

  it('О96: минуты в отчёте от человека — REPORT_NO_MINUTES, сколько бы ни назвал', () => {
    const mine = expectOk(ReportAr.create(about, VERA, T0));
    const { personId: _, ...common } = about;
    const general = expectOk(ReportAr.create(common, VERA, T0));
    for (const report of [mine, general]) {
      const before = report.snapshot();
      for (const minutes of [90, 1441]) {
        const res = report.revise({ text: 'Макет', minutes }, T1);
        expectErr(res, 'REPORT_NO_MINUTES');
      }
      expect(report.snapshot()).toEqual(before);
    }
  });

  it('строки людей в отчёте о человеке — REPORT_NOT_SUMMARY', () => {
    const report = bySchool();
    const people = [{ personId: OLEG, text: 'Вёрстка' }];
    const res = report.revise({ text: 'Поток', people }, T1);
    expectErr(res, 'REPORT_NOT_SUMMARY');
    expect(wordsOf(report)).toEqual({ text: 'Сдала макет', at: T0 });
  });

  it('стёртый не правится, хоть бы и со строками', () => {
    const report = bySchool();
    expectOk(report.erase(T1));
    const { people } = summary;
    expectErr(report.revise({ text: 'Снова', people }, T2), 'REPORT_ERASED');
    expect(wordsOf(report)).toBeUndefined();
  });
});

describe('ReportAr.erase', () => {
  it('слов и прежних редакций нет, остаётся след; повтор — успех, миг прежний', () => {
    const report = bySchool();
    expectOk(report.revise({ text: 'Макет приняли' }, T1));
    const { words: _, version, updatedAt, ...kept } = report.snapshot();
    expectOk(report.erase(T2));
    const erased = report.snapshot();
    expect(erased).toStrictEqual({
      ...{ ...kept, version: version + 1, updatedAt: T2, erasedAt: T2 },
    });
    expect(updatedAt).toBe(T1);

    expectOk(report.erase(T3));
    expect(report.snapshot()).toEqual(erased);
    expect(report.pullEvents()).toEqual([]);
  });
});

describe('ReportAr.isBy: кто записал', () => {
  it('приложение — только оно, человек — только он', () => {
    const mine = expectOk(ReportAr.create(about, VERA, T0));
    expect(bySchool().isBy({ ...SCHOOL })).toBe(true);
    expect(bySchool().isBy({ app: 'u7-dev' })).toBe(false);
    expect(bySchool().isBy(VERA)).toBe(false);
    expect(mine.isBy(VERA)).toBe(true);
    expect(mine.isBy(ANNA)).toBe(false);
    expect(mine.isBy(SCHOOL)).toBe(false);
  });
});

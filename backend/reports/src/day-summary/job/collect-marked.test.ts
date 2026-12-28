import { beforeEach, describe, expect, it } from 'bun:test';
import { ok } from 'dmg-core';
import { expectOk, testUuid } from 'dmg-core/testing';
import {
  COMPANY,
  DAWN,
  DAY,
  DaySummaryJobStand,
  HOUR,
  NESTED,
  PAY,
  REFUND,
  SITE,
} from './day-summary-job.fixture';

const END = DAWN + DAY;
const TODAY = '2027-01-11';
/** Проект во вложенной компании. */
const FLOW = testUuid('flow');

let stand: DaySummaryJobStand;
beforeEach(() => {
  stand = new DaySummaryJobStand();
  for (const id of [COMPANY, NESTED]) stand.collectedUpTo(DAWN, id);
});
const collect = async (at = END) => expectOk(await stand.run(at));
const made = (place: string) => stand.of(place).map((row) => row.made);

describe('CollectDaySummariesJob — помеченное', () => {
  it.each(['auto', 'sensitive'] as const)(
    'О79: «%s» — итог словами приложения, модель не звали, помехи нет и выше',
    async (mark) => {
      await stand.mark(SITE, mark);
      stand.work('чек', PAY, DAWN + HOUR, 'Нет доступа');
      stand.report('урок', TODAY, DAWN + 2 * HOUR);
      await collect();
      expect(stand.asked).toEqual([]);
      const [[site], [company]] = [stand.of(SITE), stand.of(COMPANY)];
      expect(site).toMatchObject({
        ...{ made: 'app', words: { text: 'урок', blockers: [] } },
        entered: [{ kind: 'report', id: testUuid('урок') }],
        standing: { accepted: 3, total: 5 },
      });
      expect(company?.words.text).toContain('урок');
      expect(company?.words.blockers).toEqual([]);
      expect(made(PAY)).toEqual([]);
    },
  );

  it('О80, О81: не прислали — «Данных нет», компании итога нет, а день собран', async () => {
    await stand.mark(SITE);
    stand.work('чек', PAY, DAWN + HOUR);
    await collect();
    expect(stand.repo.saved).toHaveLength(1);
    expect(stand.of(SITE)[0]).toMatchObject({
      ...{ made: 'none', words: { text: 'Данных нет' }, entered: [] },
    });
    expect(stand.of(SITE)[0]?.model).toBeUndefined();
    expect([stand.asked, stand.upTo()]).toEqual([[], END]);
  });

  it('О80: закрыты проект и цель — итога нет', async () => {
    const at = stand.polises.findIndex(({ polisId }) => polisId === SITE);
    const [site] = stand.polises.splice(at, 1);
    if (!site) throw new Error('проекта нет');
    const closed = { basis: 'Окончен', at: DAWN };
    stand.polises.push({ ...site, closed });
    const pay = stand.deals.findIndex(({ projectId }) => projectId === PAY);
    const [deal] = stand.deals.splice(pay, 1);
    if (!deal) throw new Error('цели нет');
    stand.deals.push({ ...deal, closed: true });
    for (const id of [SITE, PAY, REFUND]) await stand.mark(id);
    await collect();
    // Открытой осталась одна вложенная цель.
    expect(stand.repo.saved.map(({ goalId }) => goalId)).toEqual([REFUND]);
  });

  it('О84: метка над вложенной компанией действует и в ней; «Данных нет» — не у неё', async () => {
    const flow = { polisId: FLOW, name: 'Поток', kind: 'project' };
    stand.polises.push({ ...flow, parentId: NESTED });
    await stand.mark(COMPANY);
    const lesson = testUuid('lesson');
    const deal = { projectId: lesson, name: 'Урок', polisId: FLOW };
    stand.deals.push({ ...deal, stages: [] });
    stand.work('чек', lesson, DAWN + HOUR);
    await collect();
    expect([made(FLOW), made(lesson), made(NESTED)]).toEqual([[], [], []]);
    expect(made(COMPANY)).toEqual(['none']);
    expect(stand.upTo(NESTED)).toBe(END);
  });

  it('пометили, пока цель ждала модель, — о проекте её уже не зовут', async () => {
    stand.work('чек', REFUND, DAWN + HOUR);
    stand.work('возврат', REFUND, DAWN + 2 * HOUR);
    stand.work('касса', PAY, DAWN + 3 * HOUR);
    stand.answer = async (name) => {
      if (name === 'Возврат') await stand.mark(SITE);
      return ok({ text: name, people: [], drop: [] });
    };
    await collect();
    expect(stand.asked.map(({ name }) => name)).toEqual(['Возврат']);
    expect([made(PAY), made(SITE), made(COMPANY)]).toEqual([[], ['none'], []]);
  });

  it('О88: сняли — прежнее «Данных нет» на месте, следующий итог обычный', async () => {
    await stand.mark(SITE);
    stand.work('чек', PAY, DAWN + HOUR);
    await collect();
    await stand.mark(SITE, null);
    stand.work('касса', PAY, END + HOUR);
    await collect(END + DAY);
    expect(made(SITE)).toEqual(['none', 'record']);
    expect(stand.of(SITE)[1]?.entered).toEqual([
      { kind: 'work', id: testUuid('касса') },
    ]);
  });
});

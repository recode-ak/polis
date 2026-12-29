import { expect, it } from 'bun:test';
import { CompanyDayNoticeEvents } from './company-day-notice.events';

it('весть — наружу; слов и имён в ней нет', () => {
  const { summaryReady } = CompanyDayNoticeEvents;
  expect(summaryReady.exposed).toBe(true);
  expect(Object.keys(summaryReady.payload.entries)).toEqual([
    ...['app', 'polisId', 'summaryId', 'day', 'from', 'to', 'week'],
  ]);
});

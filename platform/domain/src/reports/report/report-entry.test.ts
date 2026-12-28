import { describe, expect, it } from 'bun:test';
import { SensitiveMask } from 'dmg-core';
import { TEST_NOW, testUuid } from 'dmg-core/testing';
import { ReportEntryVo } from './report-entry';

describe('ReportEntryVo', () => {
  it('в журнал операций тема, помеха и слова не попадают, остальное — как есть', () => {
    const entry = {
      ...{ kind: 'work', id: testUuid('work'), day: '2026-01-01' },
      ...{ at: TEST_NOW, polis: { polisId: testUuid('p'), name: 'Школа' } },
    };
    const work = { recordedAt: TEST_NOW, stage: { stage: 1, name: 'Форма' } };
    const said = {
      ...entry,
      work: { ...work, topic: 'Вход', blocker: 'Нет ключа' },
      words: { text: 'Войти можно', at: TEST_NOW },
    };
    const hidden = '[redacted]';
    expect(new SensitiveMask().apply(ReportEntryVo, said)).toEqual({
      ...entry,
      work: { ...work, topic: hidden, blocker: hidden },
      words: hidden,
    });
  });
});

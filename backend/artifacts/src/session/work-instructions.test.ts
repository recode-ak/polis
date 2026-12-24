import { expect, it } from 'bun:test';
import { WORK_INSTRUCTIONS } from './work-instructions';

// Хорошо ли модель отвечает, показывает только проба. Здесь — то, без чего
// ответ не примут, и правила, нарушение которых проба нашла.

it('названы все поля ответа и JSON, без которого JSON-режим не включить', () => {
  for (const word of [
    'JSON',
    '"topic"',
    '"phrase"',
    '"blocker"',
    '"details"',
  ]) {
    expect(WORK_INSTRUCTIONS).toContain(word);
  }
});

it('того, кто говорит с агентом, заказчиком не называть', () => {
  expect(WORK_INSTRUCTIONS).toContain('Не называй его заказчиком');
});

it('то же дело звать прежней темой', () => {
  expect(WORK_INSTRUCTIONS).toContain('Прежние темы проекта');
});

it('задуманное не выдавать за сделанное', () => {
  expect(WORK_INSTRUCTIONS).toContain('Задуманное не описывай как сделанное');
});

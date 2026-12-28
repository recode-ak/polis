import type { TextBuilder } from 'dmg-ui/chat-ui';
import type { FactVo } from './fact';

/** Дописать строки «**Подпись:** значение»; каждая — с новой строки. */
export const appendFacts = (text: TextBuilder, facts: readonly FactVo[]) => {
  facts.forEach((fact, i) => {
    if (i > 0) text.line();
    text.bold(`${fact.label}:`).text(` ${fact.text}`);
  });
  return text;
};

/** Они же для уведомления: там только простой текст. */
export const factLines = (facts: readonly FactVo[]): string[] =>
  facts.map(({ label, text }) => `${label}: ${text}`);

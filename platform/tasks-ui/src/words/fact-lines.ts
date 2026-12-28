import type { TextBuilder } from 'dmg-ui/chat-ui';
import type { TaskFactVo } from './fact';

/**
 * Подпись готовой строки — до первого «: »; «10:30» не делит. Длиннее 30
 * знаков — уже не подпись, а половина фразы.
 */
const LABELED = /^([^\n]{1,30}?): ([\s\S]*)$/;

/** Готовая строка карточки вида: подпись от значения `dmg-ui` не отделяет. */
const appendLine = (text: TextBuilder, line: string) => {
  const [, label, value] = LABELED.exec(line) ?? [];
  return label === undefined
    ? text.text(line)
    : text.bold(`${label}:`).text(` ${value}`);
};

/**
 * Дописать строки «**Подпись:** значение»; каждая — с новой строки. Готовая
 * строка делится сама, без подписи — остаётся как есть.
 */
export const appendFacts = (
  text: TextBuilder,
  facts: readonly (TaskFactVo | string)[],
) => {
  facts.forEach((fact, i) => {
    if (i > 0) text.line();
    if (typeof fact === 'string') appendLine(text, fact);
    else text.bold(`${fact.label}:`).text(` ${fact.text}`);
  });
  return text;
};

/** Они же для уведомления: там только простой текст. */
export const factLines = (facts: readonly TaskFactVo[]): string[] =>
  facts.map(({ label, text }) => `${label}: ${text}`);

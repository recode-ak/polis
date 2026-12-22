import { F } from 'dmg-core';
import * as v from 'valibot';
import { InvisibleChars } from './invisible-chars';

/**
 * Знаки, которые двигают строку или курсор либо меняют направление письма:
 * управляющие, разделители строк и абзацев, `bidi`-переключатели. Рядом с
 * записями истории такой текст выглядел бы чужой записью.
 */
const LAYOUT = /[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u;

/** Из одних невидимых знаков и пробелов текст не состоит. */
const isVisible = (text: string) => InvisibleChars.strip(text).trim() !== '';

/** Одна строка: имя, основание. */
function line(label: string) {
  return v.pipe(
    F.string(label),
    v.transform((text: string) => text.trim()),
    v.check(isVisible, 'Нужен текст: пустое не подходит'),
    v.check(
      (text) => !LAYOUT.test(text),
      'Текст в одну строку, без табуляции и служебных знаков',
    ),
  );
}

/** Текст в несколько строк: описание, путь к голосу. */
function block(label: string) {
  return v.pipe(
    F.string(label),
    v.transform((text: string) => text.replaceAll('\r\n', '\n').trim()),
    v.check(isVisible, 'Нужен текст: пустое не подходит'),
    v.check(
      (text) => !LAYOUT.test(text.replaceAll('\n', '')),
      'Обычный текст, без табуляции и служебных знаков',
    ),
  );
}

/**
 * Поля текста, который вводит человек. Края обрезает `transform`, а не
 * `v.trim`: его платформа не переводит в JSON Schema (MAN-03).
 */
export const TextFields = { line, block };

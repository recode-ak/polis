import { describe, expect, it } from 'bun:test';
import * as v from 'valibot';
import { TextFields } from './text-fields';

// Тексты, которые ввёл человек, клиент API покажет рядом с записями истории:
// знак, который двигает строку или курсор, подделал бы чужую запись.

type Text = v.GenericSchema<string>;

const line: Text = TextFields.line('Имя');
const block: Text = TextFields.block('Путь');

const accepts = (schema: Text, text: string) => v.parse(schema, text);
const rejects = (schema: Text, text: string) =>
  !v.safeParse(schema, text).success;

describe('TextFields: общее для строки и текста', () => {
  for (const [name, schema] of Object.entries({ line, block })) {
    it(`${name}: края обрезаются`, () => {
      expect(accepts(schema, '  u7 dev \n')).toBe('u7 dev');
    });

    it(`${name}: пустое, пробелы и невидимые знаки — отказ`, () => {
      for (const text of ['', '   ', '\n', '\u200b', ' \u2060 ']) {
        expect(rejects(schema, text)).toBe(true);
      }
    });

    it(`${name}: управляющие знаки и смена направления письма — отказ`, () => {
      const codes = ['\u001b[1A', '\t', '\u0085', '\u2028', '\u2029'];
      for (const code of [...codes, '\u202e', '\u2066']) {
        expect(rejects(schema, `a${code}b`)).toBe(true);
      }
    });
  }
});

describe('TextFields: перевод строки', () => {
  it('line — отказ', () => {
    expect(rejects(line, 'u7\n  7  14 мар 2027   Вера — голос дан')).toBe(true);
    expect(rejects(line, 'u7\rВера')).toBe(true);
  });

  it('block — остаётся, перевод строки Windows приводится к одному знаку', () => {
    expect(accepts(block, 'раз\r\n\r\nдва')).toBe('раз\n\nдва');
    expect(rejects(block, 'раз\rдва')).toBe(true);
  });
});

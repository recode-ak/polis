import { describe, expect, it } from 'bun:test';
import { notesIn } from './work-notes';

const NOW = Date.UTC(2027, 0, 11, 5);
const MINUTE = 60_000;

const mark = (fields: object = {}) =>
  `polis-work ${JSON.stringify({
    ...{ v: 1, at: NOW, project: 'studio/завод', text: 'Войти можно.' },
    ...fields,
  })}`;
const read = (...lines: string[]) => notesIn(lines.join('\n'), NOW);
const note = { project: 'studio/завод', text: 'Войти можно.' };

describe('notesIn', () => {
  it('метка — целая строка среди прочего вывода; их бывает несколько', () => {
    const full = { stage: 3, blocker: 'Ждём доступ', explicit: true };
    expect(
      read('записано: studio/завод', mark(), 'ещё', `${mark(full)}\r`, ''),
    ).toEqual([note, { ...note, ...full }] as never);
  });

  it('не с начала строки или с хвостом — обычный вывод', () => {
    expect(
      read(` ${mark()}`, `7\t${mark()}`, `> ${mark()}`, `${mark()} и ещё`),
    ).toEqual([]);
  });

  it('старше или новее строки сессии больше чем на 5 минут — чужой текст', () => {
    const at = (shift: number) => mark({ at: NOW + shift });
    expect(read(at(-5 * MINUTE), at(5 * MINUTE))).toHaveLength(2);
    expect(read(at(-5 * MINUTE - 1), at(5 * MINUTE + 1))).toEqual([]);
  });

  it('не по схеме — обычный вывод, без отказа; лишнее поле не мешает', () => {
    expect(
      read(
        'polis-work {',
        'polis-work null',
        mark({ v: 2 }),
        mark({ at: 'сейчас' }),
        mark({ project: 5 }),
        mark({ text: ' ' }),
        mark({ stage: 1.5 }),
        mark({ stage: 0 }),
        mark({ blocker: 5 }),
      ),
    ).toEqual([]);
    expect(read(mark({ machine: 'm-1' }))).toEqual([note]);
  });
});

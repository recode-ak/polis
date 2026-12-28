import { describe, expect, it, setSystemTime } from 'bun:test';
import { ExternalListPolisesUcDef } from '@polis/domain/polis/contract';
import { ExternalListPersonReportsUcDef } from '@polis/domain/reports/contract';
import { MyReportsScreenDef, ReportScreenDef } from '../../index';
import {
  dec,
  down,
  Garden,
  IVAN,
  inDecember,
  NOBODYS,
  POLIS,
  SCHOOL,
  unknown,
  VERA,
} from '../../tasks-ui.fixture';
import {
  DONE,
  type Entry,
  erased,
  json,
  records,
  report,
  reportId,
  went,
} from '../reports.fixture';

inDecember();

const garden = (entries: readonly Entry[]) => {
  const own = new Garden(IVAN, DONE);
  records(own.kit.ucs, entries);
  return own;
};

const open = (entries: readonly Entry[], page?: number) =>
  garden(entries).open(MyReportsScreenDef.at({ page }));

describe('«Сделано мной»', () => {
  it('новые выше: день, место, цель и слова; стёртая — пометкой', async () => {
    const { look } = await open([
      erased('старое', 24),
      report('Утро', 26),
      report('Вечер', 26, {
        goal: { projectId: reportId('цель'), name: 'Ремонт' },
      }),
      report('Починил кран'),
    ]);

    expect(look()).toEqual({
      text: [
        'Сделано мной',
        'За последние 30 дней',
        '',
        '1. 27 дек. · Бюро — Починил кран',
        '2. 26 дек. · Бюро · цель «Ремонт» — Вечер',
        '3. 26 дек. · Бюро — Утро',
        '4. 24 дек. · Бюро — запись стёрта',
      ].join('\n'),
      labels: ['Записать сделанное', '1', '2', '3', '4', 'В начало'],
    });
  });

  it('спрошен сам человек, 30 дней вместе с сегодняшним, в его поясе', async () => {
    const own = garden([]);
    await own.open(MyReportsScreenDef.at({}));

    expect(
      own.kit.ucs.calls.find(({ uc }) => uc === 'listPersonReports')?.input,
    ).toEqual({
      personId: IVAN.personId,
      from: '2026-11-28',
      to: '2026-12-27',
      timeZone: 'Asia/Oral',
    });
  });

  it('только своё: ни поручений, ни работы, ни отчётов приложения и чужих полисов', async () => {
    const { by: _, ...ofApp } = report('от приложения', 27, { app: 'garden' });
    const { look } = await open([
      report('поручение', 27, { kind: 'task', task: { text: 'поручение' } }),
      report('работа', 27, { kind: 'work' }),
      report('чужой рукой', 27, { by: VERA }),
      ofApp,
      report('в школе', 27, { polis: SCHOOL }),
      report('в ничьём', 27, { polis: NOBODYS }),
      report('моё'),
    ]);

    expect(look().text).toEndWith('\n\n1. 27 дек. · Бюро — моё');
    expect(look().labels).toEqual(['Записать сделанное', '1', 'В начало']);
  });

  it('пусто — сказано, написать можно', async () => {
    const { look } = await open([]);

    expect(look()).toEqual({
      text: 'Сделано мной\nЗа последние 30 дней\n\nЗаписей нет. Сделал что-то без поручения — запиши, это увидят все.',
      labels: ['Записать сделанное', 'В начало'],
    });
  });

  it('больше восьми — страницами, за концом — последняя', async () => {
    const many = Array.from({ length: 9 }, (_, i) =>
      report(`дело ${i}`, i + 1),
    );
    const first = await open(many);

    expect(first.look().text).toContain('8. 2 дек. · Бюро — дело 1');
    expect(first.look().text).not.toContain('дело 0');
    expect(first.look().labels).toContain('След. »');
    expect(first.look().labels).not.toContain('« Пред.');
    expect(went(await first.act('next'))).toEqual(
      json(MyReportsScreenDef.at({ page: 1 })),
    );

    const beyond = await open(many, 7);
    expect(beyond.look().text).toContain('дело 0');
    expect(beyond.look().labels).not.toContain('След. »');
    expect(went(await beyond.act('previous'))).toEqual(
      json(MyReportsScreenDef.at({ page: 0 })),
    );
  });

  it('длинное обрезано, восемь длинных влезают в сообщение', async () => {
    const long = Array.from({ length: 8 }, (_, i) =>
      report(`${i}`, 27, {
        words: { text: `${i}${'ю'.repeat(3999)}`, at: dec(27) },
      }),
    );
    const { look } = await open(long);

    expect(look().text).toContain(`— 7${'ю'.repeat(78)}…`);
    expect(look().text.length).toBeLessThan(4096);
  });

  it('перенос строки в записи строку списка не рвёт', async () => {
    const { look } = await open([
      report('а', 27, {
        words: { text: 'Починил кран\n\n  и  дверь', at: dec(27) },
      }),
    ]);

    expect(look().text).toEndWith('\n1. 27 дек. · Бюро — Починил кран и дверь');
  });

  it('открыть — сама запись, с её днём', async () => {
    const { act } = await open([report('а', 20)]);

    expect(went(await act('open', { reportId: reportId('а') }))).toEqual(
      json(ReportScreenDef.at({ reportId: reportId('а'), day: '2026-12-20' })),
    );
  });

  it('«Записать» — каждый раз новый id и сегодняшний день, а не день списка', async () => {
    const { act } = await open([]);
    // 19:30 UTC — в Уральске уже 28-е: список открыт вчера.
    setSystemTime(Date.UTC(2026, 11, 27, 19, 30));
    try {
      const said = [await act('write'), await act('write')].map(
        (one) =>
          (one as { address: { params: { reportId: string; day: string } } })
            .address.params,
      );

      expect(said.map(({ day }) => day)).toEqual(['2026-12-28', '2026-12-28']);
      expect(new Set(said.map((one) => one.reportId)).size).toBe(2);
    } finally {
      setSystemTime(dec(27));
    }
  });

  it.each([
    ['записи', ExternalListPersonReportsUcDef],
    ['полисы', ExternalListPolisesUcDef],
  ])('%s не прочитались — отказ, а не короткий список', async (_, uc) => {
    const own = garden([report('а')]);
    own.kit.ucs.answer(uc, down());
    expect((await own.open(MyReportsScreenDef.at({}))).look()).toEqual({
      text: 'Ответ не пришёл. Попробуй ещё раз.',
      labels: ['Повторить', 'В начало'],
    });

    own.kit.ucs.answer(uc, unknown());
    expect((await own.open(MyReportsScreenDef.at({}))).look().text).toBe(
      'Список сейчас не открывается. Попробуй позже.',
    );
  });

  it('полис закрыт — прежние записи на месте', async () => {
    const { look } = await open([report('а', 26, { polis: POLIS })]);

    expect(look().text).toContain('26 дек. · Бюро — а');
  });
});

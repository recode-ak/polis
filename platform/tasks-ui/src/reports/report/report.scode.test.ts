import { describe, expect, it } from 'bun:test';
import { ExternalListPolisesUcDef } from '@polis/domain/polis/contract';
import {
  ExternalEraseReportUcDef,
  ExternalListPersonReportsUcDef,
  ExternalReviseReportUcDef,
  ReportErrors,
} from '@polis/domain/reports/contract';
import { type AnyErrorDef, CoreErrors, ok } from 'dmg-core';
import { MyReportsScreenDef, ReportScreenDef } from '../../index';
import {
  dec,
  down,
  Garden,
  GardenChat,
  IVAN,
  inDecember,
  refusal,
  rewrite,
  SCHOOL,
  taken,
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
import { ReportView } from './report.view';

inDecember();

const ID = reportId('а');
const DOWN = 'Ответ не пришёл. Попробуй ещё раз.';
const LOST = 'Ответ на «Стереть» не пришёл. Если запись ещё на месте, повтори.';
const GONE = {
  text: 'Такой записи нет.',
  labels: ['Повторить', 'В начало'],
};

const own = (text = 'Починил кран', over: Partial<Entry> = {}) =>
  report('а', 27, { words: { text, at: dec(27) }, ...over });

const card = (text: string) =>
  `Запись\nКогда: сегодня, 27 дек.\nГде: Бюро\nСделано: ${text}`;
const TRACE = 'Запись\nКогда: сегодня, 27 дек.\nГде: Бюро\n\nЗапись стёрта';

const address = (day = '2026-12-27') =>
  ReportScreenDef.at({ reportId: ID, day });

const start = async (entry: Entry = own()) => {
  const chat = new GardenChat(IVAN, DONE);
  const now = (fresh: Entry) => records(chat.ucs, [fresh]);
  const sent = (name: string) =>
    chat.ucs.calls.filter(({ uc }) => uc === name).map(({ input }) => input);
  now(entry);
  await chat.open(address());
  return { chat, now, sent };
};

describe('запись', () => {
  const look = async (entries: readonly Entry[], day?: string) => {
    const garden = new Garden(IVAN, DONE);
    records(garden.kit.ucs, entries);
    return { garden, ...(await garden.open(address(day))) };
  };

  it('день, место, цель и слова; исправить, стереть, к записям', async () => {
    const goal = { projectId: reportId('цель'), name: 'Ремонт' };
    const { look: shown, bold, act } = await look([own('Починил', { goal })]);

    expect(shown()).toEqual({
      text: 'Запись\nКогда: сегодня, 27 дек.\nГде: Бюро · цель «Ремонт»\nСделано: Починил',
      labels: ['Исправить текст', 'Стереть', 'К записям', 'В начало'],
    });
    expect(bold()).toEqual(['Запись', 'Когда:', 'Где:', 'Сделано:']);
    expect(went(await act('list'))).toEqual(json(MyReportsScreenDef.at({})));
  });

  it('спрошен один её день', async () => {
    const { garden } = await look([]);

    expect(
      garden.kit.ucs.calls.find(({ uc }) => uc === 'listPersonReports')?.input,
    ).toEqual({
      personId: IVAN.personId,
      from: '2026-12-27',
      to: '2026-12-27',
      timeZone: 'Asia/Oral',
    });
  });

  it('стёрта — след без слов и без правки', async () => {
    const { look: shown } = await look([erased('а')]);

    expect(shown()).toEqual({
      text: TRACE,
      labels: ['К записям', 'В начало'],
    });
  });

  it.each([
    ['такой нет', [report('б')]],
    ['писал другой', [own('а', { by: VERA })]],
    ['это поручение', [own('а', { kind: 'task' })]],
    ['полис ведёт другое приложение', [own('а', { polis: SCHOOL })]],
  ])('%s — «такой записи нет»', async (_, entries) => {
    expect((await look(entries)).look()).toEqual(GONE);
  });

  it('длинные слова из другого места обрезаны', async () => {
    const { look: shown } = await look([own('ю'.repeat(4000))]);

    expect(shown().text).toEndWith(`Сделано: ${'ю'.repeat(999)}…`);
  });

  it.each([
    ['записи', ExternalListPersonReportsUcDef],
    ['полисы', ExternalListPolisesUcDef],
  ])('%s не прочитались — так и сказано', async (_, uc) => {
    const garden = new Garden(IVAN, DONE);
    records(garden.kit.ucs, [own()]).answer(uc, unknown());
    expect((await garden.open(address())).look().text).toBe(
      'Запись сейчас не открывается. Попробуй позже.',
    );

    garden.kit.ucs.answer(uc, down());
    expect((await garden.open(address())).look().text).toBe(DOWN);
  });

  it('слова есть у каждого отказа правки и стирания, кроме строк о людях и минут', () => {
    const all: readonly AnyErrorDef[] = [
      ...ExternalReviseReportUcDef.errors,
      ...ExternalEraseReportUcDef.errors,
      CoreErrors.ACCESS_DENIED,
      CoreErrors.SERVICE_UNAVAILABLE,
    ];

    expect(
      all
        .map(({ code }) => code)
        .filter((code) => ReportView.caught(code) === undefined),
    ).toEqual([
      ReportErrors.NOT_SUMMARY.code,
      ReportErrors.NO_MINUTES.code,
      ReportErrors.OVER_DAY.code,
    ]);
  });
});

describe('исправить', () => {
  it('сказано, что прежние слова останутся; новые — на экране', async () => {
    const { chat, now, sent } = await start();
    chat.ucs.answer(ExternalReviseReportUcDef, ({ input }) => {
      now(own((input as { text: string }).text));
      return ok({});
    });
    await chat.press('Исправить текст');

    expect(chat.text()).toContain(
      'Пришли запись целиком: она заменит прежнюю, но и прежнюю можно будет прочесть. Попало личное — сотри запись',
    );
    await chat.say('ю'.repeat(1001));
    expect(chat.text()).toContain('Символов должно быть не больше 1000');
    expect(sent('reviseReport')).toEqual([]);

    await chat.say('Починил два крана');

    expect(sent('reviseReport')).toStrictEqual([
      { reportId: ID, text: 'Починил два крана' },
    ]);
    expect(chat.text()).toBe(card('Починил два крана'));
  });

  it('тот же текст — «уже такая»', async () => {
    const { chat } = await start();
    chat.ucs.answer(
      ExternalReviseReportUcDef,
      refusal(ReportErrors.NOTHING_CHANGED.make()),
    );
    await chat.press('Исправить текст');
    await chat.say('Починил кран');

    expect(chat.text()).toBe(`Запись уже такая.\n\n${card('Починил кран')}`);
  });

  it('стёрли в другом окне — сказано, остался след', async () => {
    const { chat, now } = await start();
    chat.ucs.answer(
      ExternalReviseReportUcDef,
      refusal(ReportErrors.ERASED.make()),
    );
    await chat.press('Исправить текст');
    now(erased('а'));
    await chat.say('Починил два крана');

    expect(chat.text()).toBe(`Запись уже стёрли.\n\n${TRACE}`);
    expect(chat.labels()).toEqual(['К записям', 'В начало']);
  });

  it('автор не он — сказано', async () => {
    const { chat } = await start();
    chat.ucs.answer(
      ExternalReviseReportUcDef,
      refusal(
        CoreErrors.ACCESS_DENIED.make({ rule: 'canAmend', denyMessage: 'Нет' }),
      ),
    );
    await chat.press('Исправить текст');
    await chat.say('Починил два крана');

    expect(chat.text()).toStartWith(
      'Исправить и стереть запись может только тот, кто её написал.\n\nЗапись',
    );
  });

  describe('связь оборвалась', () => {
    const lost = async () => {
      const all = await start();
      all.chat.loseAnswer(ExternalReviseReportUcDef, () => all.now(own('Два')));
      await all.chat.press('Исправить текст');
      await all.chat.say('Два');
      return all;
    };

    it('написанное цело, «Отправить» приводит к исправленной', async () => {
      const { chat, sent } = await lost();
      expect(chat.text()).toContain(DOWN);
      expect(chat.text()).toContain('Два');

      await chat.press('✅ Отправить');

      expect(chat.text()).toBe(card('Два'));
      expect(sent('reviseReport')).toHaveLength(2);
    });

    it('текст изменён — виден записанный', async () => {
      const { chat } = await lost();
      await rewrite(chat, 'Три');

      expect(chat.text()).toBe(
        `Прошлая отправка уже принята.\n\n${card('Два')}`,
      );
    });

    it('первая ещё идёт — так и сказано', async () => {
      const { chat } = await lost();
      chat.ucs.answer(ExternalReviseReportUcDef, taken('in_progress'));
      await chat.press('✅ Отправить');

      expect(chat.text()).toStartWith('Прошлая отправка ещё идёт.');
    });
  });

  it('незнакомый отказ — слова платформы, написанное цело', async () => {
    const { chat } = await start();
    chat.ucs.answer(ExternalReviseReportUcDef, unknown());
    await chat.press('Исправить текст');
    await chat.say('Два');

    expect(chat.text()).toContain(CoreErrors.SERVICE_REFUSED.label);
    expect(chat.text()).not.toContain('не открывается');
    expect(chat.text()).toContain('Два');
    expect(chat.labels()).toContain('✅ Отправить');
  });
});

describe('стереть', () => {
  const asked = async () => {
    const all = await start();
    await all.chat.press('Стереть');
    return all;
  };

  it('спрошено, что останется; «Да» — и остался след', async () => {
    const { chat, now, sent } = await asked();
    chat.ucs.answer(ExternalEraseReportUcDef, () => {
      now(erased('а'));
      return ok({});
    });

    expect(chat.text()).toContain('Стереть запись?');
    expect(chat.text()).toContain(
      'Текст не вернуть, и прежний тоже. Останется след: за какой день, где и что запись стёрта. В собранном итоге дня пересказ останется',
    );
    expect(sent('eraseReport')).toEqual([]);

    await chat.press('Да');

    expect(sent('eraseReport')).toEqual([{ reportId: ID }]);
    expect(chat.text()).toBe(TRACE);
  });

  it('ответ потерялся, а запись стёрта — слова с экраном не спорят', async () => {
    const { chat, now } = await asked();
    chat.loseAnswer(ExternalEraseReportUcDef, () => now(erased('а')));
    await chat.press('Да');

    expect(chat.text()).toBe(`${LOST}\n\n${TRACE}`);
  });

  it('связь оборвалась — запись и что исход неизвестен', async () => {
    const { chat } = await asked();
    chat.ucs.answer(ExternalEraseReportUcDef, down());
    await chat.press('Да');

    expect(chat.text()).toBe(`${LOST}\n\n${card('Починил кран')}`);
    expect(chat.labels()).toContain('Стереть');
  });

  it('незнакомый отказ — сказано, запись на месте', async () => {
    const { chat } = await asked();
    chat.ucs.answer(ExternalEraseReportUcDef, unknown());
    await chat.press('Да');

    expect(chat.text()).toContain(CoreErrors.SERVICE_REFUSED.label);
    expect(chat.text()).toContain('Сделано: Починил кран');
  });

  it('записи уже нет — так и сказано', async () => {
    const { chat } = await asked();
    records(chat.ucs, []).answer(
      ExternalEraseReportUcDef,
      refusal(ReportErrors.NOT_FOUND.make({ reportId: ID })),
    );
    await chat.press('Да');

    expect(chat.text()).toContain('Такой записи нет.');
  });
});

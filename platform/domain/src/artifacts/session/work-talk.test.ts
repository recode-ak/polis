import { describe, expect, it } from 'bun:test';
import { POLIS, T0 } from './session.ar.fixture';
import type { TurnVo } from './session.state';
import { MAX_TALK, WorkTalk } from './work-talk';

const project = { name: 'Портал', result: 'Заявки идут сами' };
const turn = (reply: TurnVo['reply'], ...answers: string[]): TurnVo => ({
  line: 'l0',
  projectId: POLIS,
  startedAt: T0,
  endedAt: T0,
  touched: true,
  reply,
  answers,
  cut: [],
});
const human = (text: string) => ({ source: 'human', text }) as const;
const text = (...turns: TurnVo[]) => new WorkTalk(POLIS, turns).text(project);

describe('WorkTalk.text', () => {
  it('проект, затем реплики и ответы по порядку; ход агента — без реплики', () => {
    const said = text(
      turn(human('почини вход'), 'смотрю', 'починил'),
      turn({ source: 'channel', text: 'и меню' }),
      turn(undefined, 'сделал сам'),
    );
    expect(said).toBe(
      [
        'Проект: Портал',
        'Что он обещает: Заявки идут сами',
        'Человек: почини вход',
        'Агент: смотрю',
        'Агент: починил',
        'Человек: и меню',
        'Агент: сделал сам',
      ].join('\n\n'),
    );
  });

  it('прежние темы — после обещанного; длинный разговор режется и с ними', () => {
    const topics = ['Меню', 'Вход на сайт'];
    const say = (answer: string) =>
      new WorkTalk(POLIS, [turn(human('да'), answer)]).text({
        ...project,
        topics,
      });
    expect(say('готово')).toBe(
      [
        'Проект: Портал',
        'Что он обещает: Заявки идут сами',
        'Прежние темы проекта:\n- Меню\n- Вход на сайт',
        'Человек: да',
        'Агент: готово',
      ].join('\n\n'),
    );
    expect(say('о'.repeat(2 * MAX_TALK))).toHaveLength(MAX_TALK);
  });

  it('ровно предел — цело', () => {
    const rest = text(turn(human('да'), '')).length;
    const whole = text(turn(human('да'), 'о'.repeat(MAX_TALK - rest)));
    expect(whole).toHaveLength(MAX_TALK);
    expect(whole).not.toContain('[…]');
  });

  it('длиннее предела — режется середина длинных ответов; короткие и реплики целы', () => {
    const reply = `р${'е'.repeat(50_000)}ч`;
    const long = `начало${'о'.repeat(150_000)}конец`;
    const said = text(turn(human(reply), 'короткий', long, long));
    expect(said.length).toBeLessThanOrEqual(MAX_TALK);
    expect(said.length).toBeGreaterThan(MAX_TALK - 10);
    expect(said).toContain(reply);
    expect(said).toContain('Агент: короткий\n');
    expect(said.match(/начало/g)).toHaveLength(2);
    expect(said.match(/конец/g)).toHaveLength(2);
    expect(said.match(/ \[…\] /g)).toHaveLength(2);
  });

  it('обрезка не рвёт эмодзи пополам', () => {
    // Сдвиг на знак в начале и в конце: хоть один разрез падает внутрь пары.
    for (const [head, tail] of [
      ['', ''],
      ['x', ''],
      ['', 'x'],
      ['x', 'x'],
    ]) {
      const long = `${head}${'🙂'.repeat(150_000)}${tail}`;
      const said = text(turn(human('да'), long));
      expect(said).toContain('[…]');
      expect(said.isWellFormed()).toBe(true);
    }
  });

  it('одни реплики длиннее предела — они целы, ответов нет', () => {
    const reply = 'р'.repeat(MAX_TALK + 1);
    const said = text(turn(human(reply), 'ответ'));
    expect(said).toContain(reply);
    expect(said).not.toContain('ответ');
  });
});

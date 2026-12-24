import { describe, expect, it } from 'bun:test';
import { WorkText } from './work-text';

const answer = {
  topic: 'Вход на сайт',
  phrase: 'Войти снова можно',
  blocker: 'Ждём ответа о поддомене',
  details: 'Искали, почему терялся адрес',
};
const textOf = (raw: unknown) => {
  const res = WorkText.from(raw);
  if (!res.ok) throw new Error(res.error);
  return res.value;
};
const reason = (raw: unknown) => {
  const res = WorkText.from(raw);
  if (res.ok) throw new Error('ответ принят');
  return res.error;
};

describe('WorkText.from', () => {
  it('четыре поля — как есть; лишнее отброшено', () => {
    expect(textOf({ ...answer, note: 'x' })).toEqual(answer);
  });

  it('затора и подробностей может не быть: нет, null, пустое', () => {
    const { topic, phrase } = answer;
    for (const none of [undefined, null, '', ' \n']) {
      const raw = { topic, phrase, blocker: none, details: none };
      expect(textOf(raw)).toEqual({ topic, phrase });
    }
  });

  it('длиннее предела — обрезано, а не отвергнуто; ровно предел — цело', () => {
    const long = {
      topic: 'т'.repeat(60),
      phrase: '🙂'.repeat(201),
      blocker: 'з'.repeat(201),
      details: 'п'.repeat(1001),
    };
    const text = textOf(long);
    expect(text.topic).toBe(long.topic);
    const topic = 'т'.repeat(61);
    expect(textOf({ ...long, topic }).topic).toBe(`${'т'.repeat(59)}…`);
    expect(text.phrase).toBe(`${'🙂'.repeat(199)}…`);
    expect(text.blocker).toBe(`${'з'.repeat(199)}…`);
    expect(text.details).toBe(`${'п'.repeat(999)}…`);
  });

  it('в одну строку: переводы строк и знаки письма — пробелом', () => {
    const topic = '  Вход\n\tна\u202e сайт\u0000 ';
    expect(textOf({ ...answer, topic }).topic).toBe('Вход на сайт');
  });

  it('темы или фразы нет, поле не текст, не объект — негоден; названо поле, а не значение', () => {
    expect(reason({ ...answer, topic: ' ' })).toBe('не по схеме: topic');
    expect(reason({ ...answer, phrase: undefined })).toBe(
      'не по схеме: phrase',
    );
    expect(reason({ topic: 1, phrase: ['тайна'] })).toBe(
      'не по схеме: topic, phrase',
    );
    expect(reason({ ...answer, details: ['тайна'] })).toBe(
      'не по схеме: details',
    );
    for (const raw of ['тайна', null, undefined]) {
      expect(reason(raw)).toBe('не по схеме');
    }
    expect(reason(['тайна'])).toBe('не по схеме: topic, phrase');
  });
});

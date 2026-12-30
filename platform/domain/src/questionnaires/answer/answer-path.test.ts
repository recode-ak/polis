import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import * as v from 'valibot';
import {
  MENTOR,
  type OpenInput,
  ROUND,
  STUDENT,
  T0,
  T1,
  T2,
} from '../round/round.fixture';
import { OpenRoundInput } from '../round/round.state';
import { AnswerAr } from './answer.ar';
import type { Place } from './answer.state';
import { checkWhole, courseOf, type Questions } from './answer-course';
import { isAnswered } from './answer-people';
import { type Said, SaidInput } from './said';
import {
  ACT_CODES,
  AT_LEAST_FIVE,
  COURSE,
  FIVE_LINES,
  GULNARA,
  LEFT_EARLY,
  LEFT_EARLY_PEOPLE,
  MARAT,
  ONE_STUDENT,
  roundOf,
  type SheetInput,
  STRONG_AND_GROW,
} from './sheets.fixture';

const ALIEN = testUuid('alien');

/** Человек идёт по листу: вопросы — те, что прошли вход `openRound`. */
class Walk {
  readonly answer = expectOk(
    AnswerAr.create({ askedId: ROUND, roundId: ROUND }, T0),
  );
  readonly questions: Questions;

  constructor(round: OpenInput) {
    const { sheets, asked } = v.parse(OpenRoundInput, round);
    const [sheet] = sheets;
    if (!sheet) throw new Error('листа нет');
    this.questions = { sheet, people: asked[0]?.people };
  }

  try(place: Place, said: Said | null, at: number = T1) {
    // Через схему входа: чего не примет она, того не скажет никто.
    v.parse(SaidInput, said);
    return this.answer.say(this.questions, { place, said }, at);
  }

  say(place: Place, said: Said | null) {
    expectOk(this.try(place, said));
    return this;
  }

  tryMark(part: string, personIds: readonly string[], at: number = T1) {
    return this.answer.mark(this.questions, { part, personIds }, at);
  }

  mark(part: string, ...personIds: string[]) {
    expectOk(this.tryMark(part, personIds));
    return this;
  }

  get course() {
    return courseOf(this.questions, this.answer);
  }

  get left() {
    return this.course.left;
  }

  /** Вопросы, которые спрашивают сейчас. */
  get path() {
    return this.course.steps.map(({ question }) => question);
  }

  stateOf(place: Partial<Place>) {
    const found = this.course.steps.find((step) =>
      Bun.deepEquals(
        [step.part, step.personId, step.question],
        [place.part, place.personId, place.question],
      ),
    );
    return found?.state;
  }

  get whole() {
    return checkWhole(this.questions, this.answer);
  }

  lack() {
    return expectErr(this.whole, 'ANSWER_NOT_WHOLE').payload as unknown;
  }
}

const chosen = (...options: string[]): Said => ({ options });
const words = (text = 'Так и было'): Said => ({ words: text });
const SKIP: Said = { skipped: true };
const ofStudent = (question: string): Place => ({
  ...{ part: 'student', personId: STUDENT, question },
});
const aboutMe = (question: string): Place => ({ part: 'me', question });
const start = (sheet: SheetInput, people?: Questions['people']) =>
  new Walk(roundOf(sheet, people));

describe('анкеты проходятся от начала до конца', () => {
  it('пять строк и случай: низкое просит объяснить', () => {
    const walk = start(FIVE_LINES, ONE_STUDENT);
    expect(walk.left).toBe(7);
    walk.say(ofStudent('case'), words());
    walk.say(ofStudent('explains'), chosen('always'));
    expect(walk.left).toBe(5);
    walk.say(ofStudent('tells'), chosen('rarely'));
    // Строка закрыта, а вопрос прибавился: сразу за ней.
    expect(walk.left).toBe(5);
    expect(walk.path.slice(1, 5)).toEqual([
      ...['explains', 'tells', 'tells-why', 'fixes'],
    ]);
    walk.say(ofStudent('tells-why'), words());
    for (const code of ['fixes', 'warns', 'helps']) {
      walk.say(ofStudent(code), chosen('sometimes'));
    }
    walk.say(ofStudent('grow'), SKIP);
    expect(walk.course).toMatchObject({ left: 0, picked: {} });
    expect(walk.stateOf(ofStudent('grow'))).toBe('skipped');
    expectOk(walk.whole);
  });

  it('не меньше пяти: набирают по одному, о каждом — свой вопрос', () => {
    const walk = start(AT_LEAST_FIVE, ONE_STUDENT);
    expect(walk.path).toEqual(['seen']);
    const seen = ofStudent('seen');
    ACT_CODES.slice(0, 5).forEach((_, at) => {
      walk.say(seen, chosen(...ACT_CODES.slice(0, at + 1)));
      const isFull = at === 4;
      expect(walk.stateOf(seen)).toBe(isFull ? 'answered' : 'partial');
      expect(walk.left).toBe(at + (isFull ? 1 : 2));
      expect(walk.lack()).toEqual(
        isFull ? ofStudent('explains-usual') : (seen as never),
      );
    });
    for (const code of ACT_CODES.slice(0, 5)) {
      walk.say(ofStudent(`${code}-usual`), chosen('often'));
    }
    expect(walk.left).toBe(0);
    expectOk(walk.whole);
  });

  it('три сильных и на вырост: вопрос держит любое из двух', () => {
    const walk = start(STRONG_AND_GROW, ONE_STUDENT);
    const [strong, grow] = [ofStudent('strong'), ofStudent('grow')];
    expect(walk.left).toBe(2);
    walk.say(strong, chosen('explains', 'tells', 'fixes'));
    const four = chosen('explains', 'tells', 'fixes', 'warns');
    const over = expectErr(walk.try(strong, four), 'ANSWER_DOES_NOT_FIT');
    expect(over.payload).toEqual({ kind: 'choice', max: 3 });
    walk.say(grow, chosen('fixes', 'warns'));
    expect(walk.path).toEqual([
      ...['strong', 'grow', 'explains-usual', 'tells-usual', 'fixes-usual'],
      'warns-usual',
    ]);
    walk.say(ofStudent('fixes-usual'), chosen('once'));
    walk.say(ofStudent('warns-usual'), chosen('rarely'));
    // «Исправляет» ушло из сильных, а на вырост осталось: сказанное цело.
    walk.say(strong, chosen('explains', 'tells', 'helps'));
    expect(walk.stateOf(ofStudent('fixes-usual'))).toBe('answered');
    walk.say(grow, chosen('warns'));
    expect(walk.stateOf(ofStudent('fixes-usual'))).toBeUndefined();
    expect(walk.stateOf(ofStudent('warns-usual'))).toBe('answered');
    for (const code of ['explains', 'tells', 'helps']) {
      walk.say(ofStudent(`${code}-usual`), chosen('always'));
    }
    expect(walk.left).toBe(0);
    expectOk(walk.whole);
  });

  it('лист ушедшего: сам отмечает, кому спасибо', () => {
    const walk = start(LEFT_EARLY, LEFT_EARLY_PEOPLE);
    // Кому спасибо — один шаг, пока не решил.
    expect(walk.left).toBe(5);
    expect(walk.course.steps.at(-1)).toEqual({
      ...{ part: 'thanks', state: 'empty' },
    });
    const reasons = { part: 'study', question: 'reasons' };
    walk.say(reasons, chosen('shy', 'other'));
    expect(walk.stateOf(reasons)).toBe('answered');
    const clarified = { ...chosen('shy', 'other'), clarify: { other: 'Дом' } };
    walk.say(reasons, clarified);
    const of = (question: string) => ({
      ...{ part: 'mentor', personId: MENTOR, question },
    });
    walk.say(of('notices'), chosen('never')).say(of('clear'), chosen('often'));
    walk.say({ part: 'stay', question: 'help' }, SKIP);
    expect(walk.left).toBe(1);
    expect(walk.lack()).toEqual({ part: 'thanks' });

    walk.mark('thanks', GULNARA, ALIEN);
    expect(walk.course.picked).toEqual({ thanks: [GULNARA, ALIEN] });
    expect(walk.left).toBe(2);
    const thanks = (personId: string) => ({
      ...{ part: 'thanks', personId, question: 'for' },
    });
    expect(walk.lack()).toEqual(thanks(GULNARA));
    walk.say(thanks(GULNARA), words('За терпение'));
    expect(walk.lack()).toEqual(thanks(ALIEN));
    walk.say(thanks(ALIEN), words('За чай'));
    expect(walk.left).toBe(0);
    expectOk(walk.whole);
    expect(walk.course.steps.slice(-3)).toEqual([
      { part: 'thanks', state: 'answered' },
      { ...thanks(GULNARA), state: 'answered', said: words('За терпение') },
      { ...thanks(ALIEN), state: 'answered', said: words('За чай') },
    ]);
    expect(walk.answer.said[0]).toEqual({ ...reasons, said: clarified });
  });

  it('анкета курса: у каждого темпа свои вопросы, все обязательны', () => {
    const walk = start(COURSE);
    expect(walk.left).toBe(8);
    walk.say(aboutMe('how_found'), {
      ...{ ...chosen('friends', 'other'), clarify: { other: 'На доске' } },
    });
    walk.say(aboutMe('interest_reason'), chosen('free'));
    walk.say(aboutMe('experience'), chosen('beginner'));
    walk.say(aboutMe('language'), chosen('js_ts'));
    walk.say(aboutMe('format'), chosen('offline'));
    walk.say(aboutMe('goals'), chosen('undecided'));
    walk.say(aboutMe('intensity'), chosen('base'));
    expect(walk.left).toBe(3);
    expect(walk.lack()).toEqual(aboutMe('base_days'));
    walk.say(aboutMe('base_days'), chosen('mon', 'wed'));
    walk.say(aboutMe('base_time'), chosen('any'));
    walk.say(aboutMe('goal_text'), words());
    expectOk(walk.whole);

    walk.say(aboutMe('intensity'), chosen('intensive'));
    expect(walk.path.slice(6)).toEqual([
      ...['intensity', 'intensive_time', 'goal_text'],
    ]);
    expect(walk.lack()).toEqual(aboutMe('intensive_time'));
    walk.say(aboutMe('intensive_time'), chosen('any'));
    expect(walk.left).toBe(0);
    expectOk(walk.whole);
  });
});

/** Часть о себе: вопросы — как даны. */
const asking = (...questions: SheetInput['parts'][number]['questions']) =>
  start({ code: 'own', parts: [{ code: 'me', about: 'self', questions }] });
const yesNo = { options: ['yes', 'no'].map((code) => ({ code, label: code })) };
const asks = (code: string, more: object = {}) => ({
  ...{ code, text: code, kind: 'choice' as const, ...yesNo, ...more },
});
const tells = (code: string, more: object = {}) => ({
  ...{ code, text: code, kind: 'words' as const, ...more },
});
const ifYes = (question: string) => ({
  showIf: [{ question, options: ['yes'] }],
});

describe('ветки', () => {
  const branched = () =>
    asking(asks('a'), asks('b', ifYes('a')), tells('c', ifYes('b')))
      .say(aboutMe('a'), chosen('yes'))
      .say(aboutMe('b'), chosen('yes'))
      .say(aboutMe('c'), words());

  it.each([
    ['сменил', chosen('no'), ['a']],
    ['снял', null, []],
    ['снял пустым выбором', chosen(), []],
    ['пропустил', SKIP, ['a']],
  ])('%s — ветка снята вся, и вторая за первой', (_name, said, left) => {
    const walk = branched();
    expect(walk.path).toEqual(['a', 'b', 'c']);
    walk.say(aboutMe('a'), said);
    expect(walk.path).toEqual(['a']);
    const { said: kept } = walk.answer;
    expect(kept.map(({ question }) => question)).toEqual(left);
    // Вернулась ветка — вернулись вопросы, а не ответы.
    walk.say(aboutMe('a'), chosen('yes'));
    expect(walk.path).toEqual(['a', 'b']);
    expect(walk.stateOf(aboutMe('b'))).toBe('empty');
  });

  it('вопрос выключенной ветки — ANSWER_OFF_PATH, и снять тоже', () => {
    const walk = asking(asks('a'), tells('b', ifYes('a')));
    expectErr(walk.try(aboutMe('b'), words()), 'ANSWER_OFF_PATH');
    walk.say(aboutMe('a'), chosen('no'));
    expectErr(walk.try(aboutMe('b'), words()), 'ANSWER_OFF_PATH');
    expectErr(walk.try(aboutMe('b'), null), 'ANSWER_OFF_PATH');
  });

  it('у каждого человека ветка своя', () => {
    const people = [STUDENT, MARAT].map((personId) => ({
      ...{ personId, as: { code: 'student', label: 'студент' } },
    }));
    const part = { code: 'student', about: 'people' as const };
    const questions = [asks('a'), tells('b', ifYes('a'))];
    const sheet = { code: 'two', parts: [{ ...part, questions }] };
    const walk = start(sheet, { student: people });
    const of = (personId: string, question: string) => ({
      ...{ part: 'student', personId, question },
    });
    for (const personId of [MARAT, STUDENT]) {
      walk.say(of(personId, 'a'), chosen('yes'));
      walk.say(of(personId, 'b'), words(personId));
    }
    walk.say(of(STUDENT, 'a'), chosen('no'));
    // Хранится в порядке листа, а не нажатий.
    expect(walk.answer.said).toEqual([
      { ...of(STUDENT, 'a'), said: chosen('no') },
      { ...of(MARAT, 'a'), said: chosen('yes') },
      { ...of(MARAT, 'b'), said: words(MARAT) },
    ]);
  });
});

describe('выбор, уточнение, пропуск', () => {
  const three = {
    options: ['a', 'b', 'c'].map((code) => ({ code, label: code })),
  };

  it('max без min — от одного; min и max — между ними', () => {
    const walk = asking(
      asks('upto', { ...three, max: 2 }),
      asks('both', { ...three, min: 2, max: 3 }),
    );
    walk.say(aboutMe('upto'), chosen('a'));
    walk.say(aboutMe('both'), chosen('a'));
    expect(walk.stateOf(aboutMe('upto'))).toBe('answered');
    expect(walk.stateOf(aboutMe('both'))).toBe('partial');
    expect(walk.left).toBe(1);
    walk.say(aboutMe('upto'), chosen('a', 'b'));
    walk.say(aboutMe('both'), chosen('a', 'b'));
    expect(walk.left).toBe(0);
    const over = walk.try(aboutMe('upto'), chosen('a', 'b', 'c'));
    expect(expectErr(over, 'ANSWER_DOES_NOT_FIT').payload).toEqual({
      ...{ kind: 'choice', max: 2 },
    });
  });

  it('уточнение — к выбранному варианту, который его просит', () => {
    const options = [
      { code: 'yes', label: 'Да', clarify: true },
      { code: 'no', label: 'Нет' },
      { code: 'other', label: 'Другое', clarify: true },
    ];
    const walk = asking(asks('a', { options, max: 2 }));
    const place = aboutMe('a');
    const say = (codes: string[], clarify: Record<string, string>) =>
      walk.try(place, { options: codes, clarify });
    expect(expectOk(say(['yes'], { yes: 'Точно' })).changed).toBe(true);
    for (const [codes, clarify] of [
      [['yes', 'no'], { no: 'Не просят' }],
      [['yes'], { other: 'Не выбран' }],
      [[], { yes: 'Не выбран' }],
    ] as const) {
      const res = say([...codes], clarify);
      expect(expectErr(res, 'ANSWER_DOES_NOT_FIT').payload).toEqual({
        kind: 'choice',
      });
    }
    const alien = say(['yes'], { x: 'Нет такого' });
    expect(expectErr(alien, 'ANSWER_NO_SUCH_OPTION').payload).toEqual({
      option: 'x',
    });
    expect(walk.answer.said[0]?.said).toEqual({
      ...{ options: ['yes'], clarify: { yes: 'Точно' } },
    });
    // Без уточнений и с пустым списком — одно и то же.
    expect(expectOk(say(['yes'], {})).changed).toBe(true);
    expect(walk.answer.said[0]?.said).toEqual(chosen('yes'));
    expect(expectOk(walk.try(place, chosen('yes'))).changed).toBe(false);
  });

  it('пропуск закрывает шаг, но ответом не считается', () => {
    const walk = asking(asks('a'), tells('b'));
    walk.say(aboutMe('a'), SKIP).say(aboutMe('b'), SKIP);
    expect(walk.course).toMatchObject({
      ...{ state: 'started', left: 0 },
      steps: [
        { state: 'skipped', said: SKIP },
        { state: 'skipped', said: SKIP },
      ],
    });
    expect(isAnswered(walk.answer)).toBe(false);
    walk.say(aboutMe('b'), words());
    expect(isAnswered(walk.answer)).toBe(true);
  });

  it('обязательный не пропустить, снять можно; без него не закончить', () => {
    const walk = asking(
      tells('free'),
      asks('must', { required: true }),
      tells('why', { ...ifYes('must'), required: true }),
    );
    expect(walk.lack()).toEqual(aboutMe('must'));
    expectErr(walk.try(aboutMe('must'), SKIP), 'ANSWER_REQUIRED');
    expectErr(walk.try(aboutMe('why'), SKIP), 'ANSWER_OFF_PATH');
    walk.say(aboutMe('must'), chosen('yes'));
    expect(walk.lack()).toEqual(aboutMe('why'));
    walk.say(aboutMe('why'), words());
    expectOk(walk.whole);
    walk.say(aboutMe('must'), null);
    expect(walk.lack()).toEqual(aboutMe('must'));
    walk.say(aboutMe('must'), chosen('no'));
    expectOk(walk.whole);
  });

  it('недобранный: обязательный мешает закончить, прочий — нет', () => {
    const walk = asking(
      asks('free', { ...three, min: 2, max: 3 }),
      asks('must', { ...three, min: 2, max: 3, required: true }),
    );
    walk.say(aboutMe('free'), chosen('a')).say(aboutMe('must'), chosen('a'));
    expect(walk.lack()).toEqual(aboutMe('must'));
    walk.say(aboutMe('must'), chosen('a', 'b'));
    expectOk(walk.whole);
    expect(walk.left).toBe(1);
  });
});

describe('AnswerAr.mark', () => {
  const thanks = (
    more: object = { canAdd: { as: { code: 'other', label: 'другой' } } },
    question: object = {},
  ) =>
    start(
      {
        code: 'thanks',
        parts: [
          {
            ...{ code: 'thanks', about: 'people', pick: true, ...more },
            questions: [tells('for', question)],
          },
          { code: 'me', about: 'self', questions: [tells('self')] },
        ],
      },
      { thanks: LEFT_EARLY_PEOPLE.thanks },
    );
  const of = (personId: string): Place => ({
    ...{ part: 'thanks', personId, question: 'for' },
  });

  it('до отметки о людях не спрашивают; вопросы — в порядке отметок', () => {
    const walk = thanks();
    expectErr(walk.try(of(MARAT), words()), 'ANSWER_OFF_PATH');
    walk.mark('thanks', GULNARA, MARAT);
    expect(walk.course).toEqual({
      ...{ state: 'started', lastSavedAt: T1, left: 3 },
      picked: { thanks: [GULNARA, MARAT] },
      steps: [
        { part: 'thanks', state: 'answered' },
        { ...of(GULNARA), state: 'empty' },
        { ...of(MARAT), state: 'empty' },
        { ...aboutMe('self'), state: 'empty' },
      ],
    });
    // Отметил, но не сказал.
    expect(isAnswered(walk.answer)).toBe(false);
  });

  it('сняли — сказанное о нём снято, о других цело; вернули — пусто', () => {
    const walk = thanks().mark('thanks', MARAT, GULNARA);
    walk.say(aboutMe('self'), words('О себе'));
    walk.say(of(MARAT), words('Марату')).say(of(GULNARA), words('Гульнаре'));
    walk.mark('thanks', GULNARA);
    expect(walk.answer.said).toEqual([
      { ...of(GULNARA), said: words('Гульнаре') },
      { ...aboutMe('self'), said: words('О себе') },
    ]);
    walk.mark('thanks', MARAT, GULNARA);
    expect(walk.stateOf(of(MARAT))).toBe('empty');
    walk.mark('thanks');
    expect(walk.course).toMatchObject({ picked: { thanks: [] }, left: 0 });
    expect(walk.answer.said).toHaveLength(1);
  });

  it('повтор — не перемена; «никого» — решение, и оно перемена', () => {
    const walk = thanks();
    expect(expectOk(walk.tryMark('thanks', [])).changed).toBe(true);
    const { version } = walk.answer;
    expect(expectOk(walk.tryMark('thanks', [], T2)).changed).toBe(false);
    expect(walk.answer.version).toBe(version);
    expect(walk.answer.lastSavedAt).toBe(T1);
    walk.mark('thanks', MARAT);
    expect(expectOk(walk.tryMark('thanks', [MARAT])).changed).toBe(false);
  });

  it('обязательный вопрос требует решить, о ком; «никого» годится', () => {
    const conditional = {
      ...{ code: 'thanks', about: 'people' as const, pick: true as const },
      questions: [asks('a'), tells('b', { ...ifYes('a'), required: true })],
    };
    const sheet = { code: 'thanks', parts: [conditional] };
    const walk = start(sheet, { thanks: LEFT_EARLY_PEOPLE.thanks });
    expect(walk.lack()).toEqual({ part: 'thanks' });
    walk.mark('thanks');
    expectOk(walk.whole);
    // Обязательного нет — можно и не решать.
    expectOk(thanks().whole);
  });

  it('добавить можно, только где разрешено; отказ ничего не меняет', () => {
    const closed = thanks({});
    const res = closed.tryMark('thanks', [MARAT, ALIEN, STUDENT]);
    expect(expectErr(res, 'ANSWER_CANNOT_ADD').payload as unknown).toEqual({
      personId: ALIEN,
    });
    expect(closed.answer.picked).toEqual({});
    closed.mark('thanks', MARAT);
    const open = thanks().mark('thanks', ALIEN);
    expect(open.answer.picked).toEqual({ thanks: [ALIEN] });
  });

  it('о ком спросить сервис людей: добавлен и ещё не отмечен', () => {
    const walk = thanks();
    const strangers = (...personIds: string[]) => {
      const marked = { part: 'thanks', personIds };
      return expectOk(walk.answer.strangers(walk.questions, marked));
    };
    expect(strangers(MARAT, ALIEN, STUDENT)).toEqual([ALIEN, STUDENT]);
    walk.mark('thanks', ALIEN);
    expect(strangers(MARAT, ALIEN, STUDENT)).toEqual([STUDENT]);
    expect(strangers()).toEqual([]);
  });

  it('части нет, она без отметок или не о людях — ANSWER_OFF_PATH', () => {
    const walk = thanks();
    for (const part of ['me', 'other']) {
      expectErr(walk.tryMark(part, []), 'ANSWER_OFF_PATH');
    }
    const plain = start(FIVE_LINES, ONE_STUDENT);
    expectErr(plain.tryMark('student', [STUDENT]), 'ANSWER_OFF_PATH');
  });

  it('отмечать некого и добавить нельзя — шагов нет, закончить можно', () => {
    const part = {
      ...{ code: 'thanks', about: 'people' as const, pick: true as const },
      questions: [tells('for', { required: true })],
    };
    const empty = start({ code: 'thanks', parts: [part] });
    expect(empty.course.steps).toEqual([]);
    expectOk(empty.whole);
    expectErr(empty.tryMark('thanks', []), 'ANSWER_OFF_PATH');
    const canAdd = { as: { code: 'other', label: 'другой' } };
    const open = start({ code: 'thanks', parts: [{ ...part, canAdd }] });
    expect(open.course.steps).toEqual([{ part: 'thanks', state: 'empty' }]);
    open.mark('thanks', ALIEN);
    expect(open.lack()).toEqual(of(ALIEN));
  });
});

describe('ответ на входе', () => {
  const isGood = (said: unknown) => v.safeParse(SaidInput, said).success;

  it('уточнение — слова до 4000 знаков, пропуск — только true', () => {
    const clarified = (text: string) => ({
      ...{ options: ['a'], clarify: { a: text } },
    });
    expect(isGood(clarified('я'.repeat(4000)))).toBe(true);
    expect(isGood(clarified('я'.repeat(4001)))).toBe(false);
    expect(isGood(clarified(' '))).toBe(false);
    expect(isGood({ skipped: true })).toBe(true);
    expect(isGood({ skipped: false })).toBe(false);
    expect(isGood({ skipped: true, words: 'и слова' })).toBe(false);
  });
});

import {
  GetPolisUcDef,
  PolisErrors,
  PolisModuleDef,
} from '@polis/domain/polis/contract';
import {
  CloseAppTaskUcDef,
  OpenAppTaskUcDef,
  ProjectsModuleDef,
} from '@polis/domain/projects/contract';
import {
  type OpenRoundUcDef,
  QuestionnairesModuleDef,
  type SaveAnswerUcDef,
} from '@polis/domain/questionnaires/contract';
import {
  type Caller,
  CoreErrors,
  type Identified,
  type InputOf,
  ok,
  SystemCaller,
  Trace,
  UserCaller,
} from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import { StubFacade, testAppContext, testUuid } from 'dmg-core/testing';
import { GetMyAnswerUc } from './answer/uc/get-my-answer.uc';
import { SaveAnswerUc } from './answer/uc/save-answer.uc';
import { AnswerSqliteRepo } from './infra/answer.sqlite-repo';
import { questionnairesStore } from './infra/questionnaires.store';
import { RoundSqliteRepo } from './infra/round.sqlite-repo';
import type { QuestionnairesDeps } from './questionnaires.module';
import { FinishAnswerUc } from './round/uc/finish-answer.uc';
import { GetRoundUc } from './round/uc/get-round.uc';
import { OpenRoundUc } from './round/uc/open-round.uc';

export const SCHOOL = 'open-school';
export const ROUND = testUuid('round');
export const POLIS = testUuid('polis');
export const STUDENT = testUuid('student');
export const MENTOR = testUuid('mentor');
export const ALIEN = testUuid('alien');
export const BY_MENTOR = testUuid('by-mentor');
export const BY_STUDENT = testUuid('by-student');
export const T0 = Date.UTC(2027, 0, 11, 9);
export const T1 = T0 + 1000;
export const T2 = T1 + 1000;

export const as = (uuid: string) => new UserCaller<Identified>({ uuid });
const from = { module: 'rounds', kind: 'job', name: 'sync' } as const;
/** Приложение само: человека за вызовом нет. */
export const ALONE = new SystemCaller<Identified>(from);
/** Приложение, когда его операцию позвал человек. */
export const behind = (uuid: string) =>
  new SystemCaller<Identified>(from, as(uuid));

/** След запроса из приложения; `null` — без подписи. */
export const fromApp = (name: string | null) =>
  Trace.fromRequest({
    requestId: crypto.randomUUID(),
    ...(name !== null && { channel: { name } }),
  });

export type OpenInput = InputOf<typeof OpenRoundUcDef>;
type SaveInput = InputOf<typeof SaveAnswerUcDef>;

export const openInput: OpenInput = {
  ...{ roundId: ROUND, polisId: POLIS, refs: { group: 'g1' } },
  occasion: { kind: 'week', key: 'w1', label: 'Первая неделя' },
  sheets: [
    {
      code: 'mentor',
      parts: [
        {
          ...{ code: 'students', about: 'people' },
          questions: [
            {
              ...{ code: 'steps', text: 'Держит слово?', kind: 'choice' },
              options: [
                { code: 'always', label: 'Всегда' },
                { code: 'never', label: 'Никогда' },
              ],
            },
          ],
        },
        {
          ...{ code: 'week', about: 'occasion' },
          questions: [{ code: 'case', text: 'Как неделя?', kind: 'words' }],
        },
      ],
    },
    {
      code: 'student',
      parts: [
        {
          ...{ code: 'me', about: 'self' },
          questions: [{ code: 'case', text: 'Как неделя?', kind: 'words' }],
        },
      ],
    },
  ],
  asked: [
    {
      ...{ askedId: BY_MENTOR, personId: MENTOR, sheet: 'mentor' },
      people: {
        students: [
          { personId: STUDENT, as: { code: 'student', label: 'студент' } },
        ],
      },
      task: { kind: 'round.mentor', text: 'О студентах', refs: { a: '1' } },
    },
    {
      ...{ askedId: BY_STUDENT, personId: STUDENT, sheet: 'student' },
      task: { kind: 'round.student', text: 'О себе', refs: {} },
    },
  ],
};

export const mentorSays: SaveInput = {
  ...{ askedId: BY_MENTOR, part: 'students', personId: STUDENT },
  ...{ question: 'steps', said: { options: ['always'] } },
};
export const studentSays: SaveInput = {
  ...{ askedId: BY_STUDENT, part: 'me', question: 'case' },
  said: { words: 'Трудная неделя' },
};

const DEF = QuestionnairesModuleDef;

/** Чем кончилась просьба об одной задаче. */
type Break = 'before' | 'after';

/** Полис школы и задачи людей; база анкет — настоящая, в памяти. */
export class QuestionnairesStand {
  readonly polis = new StubFacade(PolisModuleDef);
  readonly projects = new StubFacade(ProjectsModuleDef);
  readonly ctx = testAppContext({ at: T0 });
  readonly store = questionnairesStore({
    path: ':memory:',
    clock: this.ctx.app.clock,
  });
  readonly roundRepo = new RoundSqliteRepo(this.store);
  readonly answerRepo = new AnswerSqliteRepo(this.store);
  readonly deps: QuestionnairesDeps = {
    app: this.ctx.app,
    facades: new ModuleFacades([this.polis, this.projects]),
    roundRepo: this.roundRepo,
    answerRepo: this.answerRepo,
  };
  ownerApp: string | undefined = SCHOOL;
  polisClosed = false;
  /** Полис не прочесть: сломан сервис, а не полис пропал. */
  polisBroken = false;
  polisLost = false;
  /** Открытые задачи: ключ — вход. */
  readonly tasks = new Map<string, InputOf<typeof OpenAppTaskUcDef>>();
  /** Исходы закрытых. */
  readonly outcomes: string[] = [];
  /** Какая по счёту просьба о задаче сорвётся: до дела или после него. */
  breaks: { left: number; when: Break } | undefined;

  constructor() {
    this.polis.answer(GetPolisUcDef, (input) => {
      const polisId = 'polisId' in input ? input.polisId : '';
      if (this.polisBroken) return CoreErrors.SERVER_INTERNAL.err();
      if (polisId !== POLIS || this.polisLost)
        return PolisErrors.NOT_FOUND.err({ polisId });
      return ok({
        ...{ polisId, name: 'Группа', ownerApp: this.ownerApp },
        ...(this.polisClosed && { closed: { at: T0, basis: 'Окончен' } }),
      }) as never;
    });
    this.projects.answer(OpenAppTaskUcDef, (input) =>
      this.asked(() => {
        const { key } = input;
        const isNew = !this.tasks.has(key);
        this.tasks.set(key, input);
        const openedFor = isNew ? input.personIds : [];
        return ok({ taskId: key, openedFor }) as never;
      }),
    );
    this.projects.answer(CloseAppTaskUcDef, ({ key, kind, outcome }) =>
      this.asked(() => {
        const closed = this.tasks.get(key)?.kind === kind;
        if (closed) {
          this.tasks.delete(key);
          this.outcomes.push(outcome);
        }
        return ok({ closed });
      }),
    );
  }

  private asked<R>(act: () => R) {
    const breaks = this.breaks;
    const isNow = breaks !== undefined && --breaks.left === 0;
    if (isNow) this.breaks = undefined;
    if (isNow && breaks.when === 'before') {
      return CoreErrors.SERVER_INTERNAL.err();
    }
    const res = act();
    return isNow ? CoreErrors.SERVER_INTERNAL.err() : res;
  }

  open(
    input: OpenInput = openInput,
    caller: Caller<Identified> = ALONE,
    app: string | null = SCHOOL,
  ) {
    return new OpenRoundUc(this.deps, DEF).handle(input, caller, fromApp(app));
  }

  save(
    input: SaveInput,
    caller: Caller<Identified>,
    app: string | null = SCHOOL,
  ) {
    return new SaveAnswerUc(this.deps, DEF).handle(input, caller, fromApp(app));
  }

  finish(
    askedId: string,
    caller: Caller<Identified>,
    app: string | null = SCHOOL,
  ) {
    const input = { askedId };
    return new FinishAnswerUc(this.deps, DEF).handle(
      input,
      caller,
      fromApp(app),
    );
  }

  mine(askedId: string, caller: Caller<Identified>) {
    const input = { askedId };
    return new GetMyAnswerUc(this.deps, DEF).handle(
      input,
      caller,
      fromApp(null),
    );
  }

  round(caller: Caller<Identified>, roundId: string = ROUND) {
    const input = { roundId };
    return new GetRoundUc(this.deps, DEF).handle(input, caller, fromApp(null));
  }

  /** Вести в базе, что ждут шину. */
  async notices(): Promise<unknown[]> {
    const waiting = await this.store.pending(100);
    return waiting.map(({ name, payload }) => ({ name, payload }));
  }

  /** Состояния задач в круге. */
  async taskStates(): Promise<string[]> {
    const round = await this.roundRepo.findById(ROUND);
    return (round?.asked ?? []).map(({ taskState }) => taskState);
  }
}

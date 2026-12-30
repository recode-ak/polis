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
  CloseDueRoundsJobDef,
  type ListPersonAnswersUcDef,
  type ListRoundsUcDef,
  type MarkPeopleUcDef,
  type OpenRoundUcDef,
  QuestionnairesModuleDef,
  type SaveAnswerUcDef,
} from '@polis/domain/questionnaires/contract';
import { GetUsersByIdsUcDef, UserModuleDef } from '@polis/domain/user/contract';
import {
  type Caller,
  CoreErrors,
  GuestCaller,
  type Identified,
  type InputOf,
  ok,
  SystemCaller,
  Trace,
  UserCaller,
} from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import {
  expectOk,
  StubFacade,
  testAppContext,
  testUuid,
} from 'dmg-core/testing';
import { EraseAnswerUc } from './answer/uc/erase-answer.uc';
import { GetMyAnswerUc } from './answer/uc/get-my-answer.uc';
import { ListPersonAnswersUc } from './answer/uc/list-person-answers.uc';
import { MarkPeopleUc } from './answer/uc/mark-people.uc';
import { ReviseAnswerUc } from './answer/uc/revise-answer.uc';
import { SaveAnswerUc } from './answer/uc/save-answer.uc';
import { AnswerSqliteRepo } from './infra/answer.sqlite-repo';
import { questionnairesStore } from './infra/questionnaires.store';
import { RoundSqliteRepo } from './infra/round.sqlite-repo';
import type { QuestionnairesDeps } from './questionnaires.module';
import { CloseDueRoundsJob } from './round/job/close-due-rounds.job';
import { unlocked } from './round/job/exclusive';
import { CloseRoundUc } from './round/uc/close-round.uc';
import { EraseOwnWordUc } from './round/uc/erase-own-word.uc';
import { FinishAnswerUc } from './round/uc/finish-answer.uc';
import { GetRoundUc } from './round/uc/get-round.uc';
import { ListRoundProgressUc } from './round/uc/list-round-progress.uc';
import { ListRoundsUc } from './round/uc/list-rounds.uc';
import { OpenRoundUc } from './round/uc/open-round.uc';
import { SayOwnWordUc } from './round/uc/say-own-word.uc';

export const SCHOOL = 'open-school';
export const ROUND = testUuid('round');
export const POLIS = testUuid('polis');
export const STUDENT = testUuid('student');
export const MENTOR = testUuid('mentor');
export const SECOND = testUuid('second');
/** О нём не спрашивали; сервис людей его знает. */
export const ALIEN = testUuid('alien');
export const BY_MENTOR = testUuid('by-mentor');
export const BY_STUDENT = testUuid('by-student');
export const T0 = Date.UTC(2027, 0, 11, 9);
export const T1 = T0 + 1000;
export const T2 = T1 + 1000;

export const GUEST = new GuestCaller();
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
type MarkInput = InputOf<typeof MarkPeopleUcDef>;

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

/** Круг, где ментор сам отмечает, кому спасибо: из двоих или кого захочет. */
export const thanksInput: OpenInput = {
  ...openInput,
  sheets: [
    {
      code: 'mentor',
      parts: [
        {
          ...{ code: 'thanks', about: 'people', pick: true },
          canAdd: { as: { code: 'other', label: 'из школы' } },
          questions: [
            { code: 'for', text: 'За что?', kind: 'words', required: true },
          ],
        },
        {
          ...{ code: 'week', about: 'occasion' },
          questions: [
            { code: 'case', text: 'Как неделя?', kind: 'words' },
            {
              ...{ code: 'late', text: 'Опоздания были?', kind: 'choice' },
              options: [
                { code: 'yes', label: 'Да', clarify: true },
                { code: 'no', label: 'Нет' },
              ],
            },
          ],
        },
      ],
    },
    ...openInput.sheets.slice(1),
  ],
  asked: openInput.asked.map((each) =>
    each.askedId === BY_MENTOR
      ? {
          ...each,
          people: {
            thanks: [STUDENT, SECOND].map((personId) => ({
              ...{ personId, as: { code: 'student', label: 'студент' } },
            })),
          },
        }
      : each,
  ),
};
/** Ментор отметил этих. */
export const marks = (...personIds: string[]): MarkInput => ({
  ...{ askedId: BY_MENTOR, part: 'thanks', personIds },
});
export const thanks = (personId: string, words: string): SaveInput => ({
  ...{ askedId: BY_MENTOR, part: 'thanks', personId, question: 'for' },
  said: { words },
});

const DEF = QuestionnairesModuleDef;

/** Чем кончилась просьба об одной задаче. */
type Break = 'before' | 'after';

/** Полис школы и задачи людей; база анкет — настоящая, в памяти. */
export class QuestionnairesStand {
  readonly polis = new StubFacade(PolisModuleDef);
  readonly projects = new StubFacade(ProjectsModuleDef);
  readonly users = new StubFacade(UserModuleDef);
  readonly ctx = testAppContext({ at: T0 });
  readonly store = questionnairesStore({
    path: ':memory:',
    clock: this.ctx.app.clock,
  });
  readonly roundRepo = new RoundSqliteRepo(this.store);
  readonly answerRepo = new AnswerSqliteRepo(this.store);
  readonly deps: QuestionnairesDeps = {
    app: this.ctx.app,
    facades: new ModuleFacades([this.polis, this.projects, this.users]),
    roundRepo: this.roundRepo,
    answerRepo: this.answerRepo,
    exclusive: unlocked,
  };
  ownerApp: string | undefined = SCHOOL;
  polisClosed = false;
  /** Полис не прочесть: сломан сервис, а не полис пропал. */
  polisBroken = false;
  polisLost = false;
  /** Кого знает сервис людей; `undefined` — он молчит. */
  known: readonly string[] | undefined = [ALIEN];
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
    this.users.answer(GetUsersByIdsUcDef, ({ userIds }) => {
      const { known } = this;
      const users = userIds.filter((uuid) => known?.includes(uuid));
      return ok({
        users: users.map((uuid) => ({ uuid, name: 'Человек' })),
        unavailable: known ? [] : userIds,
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

  mark(
    input: MarkInput,
    caller: Caller<Identified>,
    app: string | null = SCHOOL,
  ) {
    return new MarkPeopleUc(this.deps, DEF).handle(input, caller, fromApp(app));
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

  revise(
    input: SaveInput,
    caller: Caller<Identified>,
    app: string | null = SCHOOL,
  ) {
    const uc = new ReviseAnswerUc(this.deps, DEF);
    return uc.handle(input, caller, fromApp(app));
  }

  erase(
    askedId: string,
    caller: Caller<Identified>,
    app: string | null = SCHOOL,
  ) {
    const uc = new EraseAnswerUc(this.deps, DEF);
    return uc.handle({ askedId }, caller, fromApp(app));
  }

  sayOwn(
    text: string,
    caller: Caller<Identified>,
    app: string | null = SCHOOL,
    roundId: string = ROUND,
  ) {
    const uc = new SayOwnWordUc(this.deps, DEF);
    return uc.handle({ roundId, text }, caller, fromApp(app));
  }

  eraseOwn(
    caller: Caller<Identified>,
    app: string | null = SCHOOL,
    roundId: string = ROUND,
  ) {
    const uc = new EraseOwnWordUc(this.deps, DEF);
    return uc.handle({ roundId }, caller, fromApp(app));
  }

  close(
    reason = 'Вернулся',
    app: string | null = SCHOOL,
    caller: Caller<Identified> = ALONE,
  ) {
    const input = { roundId: ROUND, reason };
    return new CloseRoundUc(this.deps, DEF).handle(input, caller, fromApp(app));
  }

  progress(app: string | null = SCHOOL, caller: Caller<Identified> = ALONE) {
    const uc = new ListRoundProgressUc(this.deps, DEF);
    return uc.handle({}, caller, fromApp(app));
  }

  /** Один прогон задания: сколько кругов доведено и сколько нет. */
  async settle(deps: Partial<QuestionnairesDeps> = {}) {
    const job = new CloseDueRoundsJob({ ...this.deps, ...deps }, DEF);
    return expectOk(await job.handle(Trace.forJob(CloseDueRoundsJobDef)));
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

  rounds(
    input: InputOf<typeof ListRoundsUcDef> = {},
    caller: Caller<Identified> = GUEST,
  ) {
    return new ListRoundsUc(this.deps, DEF).handle(
      input,
      caller,
      fromApp(null),
    );
  }

  about(
    input: InputOf<typeof ListPersonAnswersUcDef>,
    caller: Caller<Identified> = GUEST,
  ) {
    const uc = new ListPersonAnswersUc(this.deps, DEF);
    return uc.handle(input, caller, fromApp(null));
  }

  /** Вести в базе, что ждут шину. */
  async notices(): Promise<unknown[]> {
    const waiting = await this.store.pending(100);
    return waiting.map(({ name, payload }) => ({ name, payload }));
  }

  /** Что журнал сервиса сказал об отставших задачах. */
  lags(): string[] {
    return this.ctx.logs
      .filter(({ level }) => level === 'warn')
      .map(({ message }) => message);
  }

  /** Состояния задач в круге. */
  async taskStates(): Promise<string[]> {
    const round = await this.roundRepo.findById(ROUND);
    return (round?.asked ?? []).map(({ taskState }) => taskState);
  }
}

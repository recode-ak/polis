import { afterAll, beforeAll, setSystemTime } from 'bun:test';
import {
  type ExternalGetParticipantsUcDef,
  type ExternalGetPolisUcDef,
  ExternalListPolisesUcDef,
  ExternalPolisModuleDef,
} from '@polis/domain/polis/contract';
import {
  ExternalAcceptStageUcDef,
  type ExternalGetTaskUcDef,
  type ExternalListPersonTasksUcDef,
  ExternalProjectsModuleDef,
} from '@polis/domain/projects/contract';
import {
  type AnyUseCaseDef,
  AppDef,
  CoreErrors,
  type DomainError,
  ErrorDef,
  err,
  type OutputOf,
  ok,
  UserCaller,
} from 'dmg-core';
import { InProcEventBus } from 'dmg-core/app';
import { MemoryLogger, testUuid } from 'dmg-core/testing';
import {
  AddressCodec,
  type AnyScreenDef,
  AppCodeLoaders,
  CodeLoader,
  CodeLoaders,
  PlugCode,
  type PlugCommands,
  PlugDef,
  type PlugGoes,
  type PlugLoadContext,
  type PlugLoaded,
  ScreenCode,
  ScreenDef,
  StoryDef,
  UiAppDef,
  UiModuleDef,
  UiSetDef,
} from 'dmg-ui';
import {
  AppChatViews,
  ChatViews,
  Conversations,
  MemoryConversationStore,
  PlainText,
  ScreenComposer,
  ScreenPresenter,
} from 'dmg-ui/chat-ui';
import { MemoryMessenger } from 'dmg-ui/chat-ui/testing';
import { UiServer } from 'dmg-ui/server';
import { MemoryUiObserver } from 'dmg-ui/testing';
import { RuntimeKit, requestTrace } from 'dmg-ui/testing/fixtures';
import * as v from 'valibot';
import {
  GiveTaskStoryDef,
  HandleTaskStoryDef,
  MyTasksScreenDef,
  TaskKindSocketDef,
  TaskOpenedNotificationDef,
  TaskRefusedNotificationDef,
  TaskSettledNotificationDef,
  TasksUiModuleDef,
  tasksChatViews,
  tasksCodes,
  ViewAuthoredTasksStoryDef,
  ViewMyTasksStoryDef,
} from './index';

// Учебное приложение «garden» с модулем пакета и своей карточкой вида.

/** Имя учебного приложения: им оно открывает свои задачи. */
export const APP = 'garden';

export const person = (name: string) => ({ personId: testUuid(name), name });
export const VERA = person('Вера');
export const IVAN = person('Иван');
export const PETR = person('Пётр');

export const POLIS = { polisId: testUuid('polis'), name: 'Бюро' };
/** Полис другого приложения и полис, у которого хозяина нет. */
export const SCHOOL = { polisId: testUuid('school'), name: 'Школа' };
export const NOBODYS = { polisId: testUuid('nobodys'), name: 'Ничей' };
export const id = (name: string) => testUuid(`task-${name}`);

/** Полдень UTC дня декабря 2026. */
export const dec = (day: number) => Date.UTC(2026, 11, day, 12);

/** Сегодня — 27 декабря 2026: год в днях виден только у чужого года. */
export const inDecember = () => {
  beforeAll(() => {
    setSystemTime(dec(27));
  });
  afterAll(() => {
    setSystemTime();
  });
};

type Listed = OutputOf<typeof ExternalListPolisesUcDef>[number];

/** Строка `listPolises`; хозяина нет, пока не назван. */
export const listed = (
  polis: Pick<Listed, 'polisId' | 'name'>,
  over: Partial<Listed> = {},
): Listed => ({
  ...polis,
  kind: 'company',
  enrollmentOpen: false,
  since: dec(1),
  leader: VERA,
  withVoice: 1,
  withoutVoice: 0,
  ...over,
});

type Polis = OutputOf<typeof ExternalGetPolisUcDef>;
type Inside = Polis['inside'][number];
type Participant = OutputOf<
  typeof ExternalGetParticipantsUcDef
>['participants'][number];

export const member = (
  who: Participant['person'],
): Polis['members'][number] => ({ person: who, since: dec(1), voice: false });

/** Полис внутри «Бюро», как его несёт ответ `getPolis`; Вера в нём состоит. */
export const inside = (name: string, over: Partial<Inside> = {}): Inside => ({
  polisId: testUuid(name),
  name,
  kind: 'project',
  parentId: testUuid('Бюро'),
  members: [member(VERA)],
  ownerApp: APP,
  ...over,
});

/** Ответ `getPolis`: Вера и Иван — члены. */
export const polis = (name: string, over: Partial<Polis> = {}): Polis => ({
  polisId: testUuid(name),
  name,
  kind: 'company',
  enrollmentOpen: false,
  since: dec(1),
  leader: VERA,
  members: [member(VERA), member(IVAN)],
  inside: [],
  ownerApp: APP,
  ...over,
});

const came = { at: dec(2), how: 'joined' } as const;

/** Нынешний участник. */
export const joined = (who: Participant['person']): Participant => ({
  person: who,
  periods: [{ periodId: testUuid('нынешний'), came }],
});

/** Бывший участник. */
export const quit = (who: Participant['person']): Participant => ({
  person: who,
  periods: [
    {
      periodId: testUuid('прошлый'),
      came,
      gone: { at: dec(3), how: 'left' },
    },
  ],
});

type Summary = OutputOf<typeof ExternalListPersonTasksUcDef>[number];
export type Task = OutputOf<typeof ExternalGetTaskUcDef>;

/** Поручение Веры Ивану, у исполнителя. */
export const errand = (name: string, over: Partial<Task> = {}): Task => ({
  taskId: id(name),
  polis: POLIS,
  text: name,
  author: VERA,
  state: 'active',
  since: dec(20),
  assignee: { person: IVAN, how: 'assigned', at: dec(20), left: false },
  vacant: false,
  ...over,
});

/** Поручение списку: исполнителя ещё нет. */
export const offered = (name: string, over: Partial<Task> = {}): Task => {
  const { assignee: _, ...rest } = errand(name);
  return {
    ...rest,
    state: 'waiting',
    people: [
      { person: IVAN, left: false },
      { person: PETR, left: false },
    ],
    ...over,
  };
};

export const KIND = 'garden.water';

/** Задача приложения; карточка вида ждёт в `refs` имя грядки. */
export const appTask = (
  name: string,
  over: Partial<NonNullable<Summary['app']>> = {},
): Task => {
  const { author: _, assignee: __, ...rest } = errand(name);
  return {
    ...rest,
    state: 'open',
    people: [{ person: IVAN, left: false }],
    app: {
      name: APP,
      kind: KIND,
      key: name,
      refs: { bed: name },
      since: dec(24),
      ...over,
    },
  };
};

/** Свой экран приложения: карточка ведёт на него, а не на экраны пакета. */
const BedScreenDef = ScreenDef.define({
  name: 'bed',
  label: 'Грядка',
  description: 'Что растёт на грядке.',
  params: v.strictObject({}),
  reads: [],
  data: v.object({}),
  actions: {},
  exits: {},
  examples: {
    one: { label: 'Грядка', description: 'Пусто.', params: {}, data: {} },
  },
});

const ViewBedStoryDef = StoryDef.define({
  name: 'viewBed',
  label: 'Грядка',
  description: 'Человек смотрит грядку.',
  callers: ['user'],
  goal: 'чтобы решить, поливать ли',
  start: BedScreenDef,
  screens: [BedScreenDef],
  outcomes: {},
});

class BedScreenCode extends ScreenCode<typeof BedScreenDef> {
  override async load() {
    return ok({});
  }
}

/** Своя карточка приложения: «Полей грядку». */
export const WaterPlugDef = PlugDef.define({
  name: 'waterTask',
  label: 'Полить',
  description: 'Грядка ждёт полива.',
  socket: TaskKindSocketDef,
  key: KIND,
  reads: [],
  data: v.object({ bed: v.pipe(v.string(), v.description('Грядка')) }),
  texts: {
    title: 'Полей грядку «{bed}»',
    lines: ['Сухо второй день', 'Прогноз: без дождя'],
    facts: ['Участок: южный', 'Воды: ведро'],
    notice: 'полей «{bed}»',
  },
  variants: {
    accept: {
      label: 'Полил',
      description: 'Грядка полита.',
      effect: 'грядка полита',
      uc: ExternalAcceptStageUcDef,
      done: 'Готово, «{bed}» полита.',
    },
    look: {
      label: 'Грядка',
      description: 'Грядка целиком.',
      effect: 'посмотреть её',
      to: (): readonly AnyScreenDef[] => [BedScreenDef],
    },
  },
});

class WaterPlugCode extends PlugCode<typeof WaterPlugDef> {
  override readonly commands: PlugCommands<typeof WaterPlugDef> = {
    accept: () => ({
      projectId: testUuid('project'),
      stage: 1,
      words: 'Полил',
      basis: 'own' as const,
    }),
  };

  override readonly go: PlugGoes<typeof WaterPlugDef> = {
    look: () => BedScreenDef.at({}),
  };

  /** Грядки «сделано» уже нет: решать нечего; на «сломано» карточка падает. */
  override async load({
    given,
  }: PlugLoadContext<typeof WaterPlugDef>): Promise<
    PlugLoaded<typeof WaterPlugDef> | undefined
  > {
    const { bed } = given.refs;
    if (bed === undefined || bed.startsWith('сделано')) return undefined;
    if (bed.startsWith('сломано')) throw new Error('грядка не ответила');
    return { data: { bed }, take: {} };
  }
}

const GardenUiModuleDef = UiModuleDef.define({
  name: 'garden',
  label: 'Огород',
  description: 'Карточки учебного приложения.',
  screens: [BedScreenDef],
  stories: [ViewBedStoryDef],
  plugs: [WaterPlugDef],
});

export const GardenAppDef = AppDef.define({
  name: APP,
  label: 'Огород',
  description: 'Учебное приложение с задачами open-polis.',
  modules: [ExternalPolisModuleDef, ExternalProjectsModuleDef],
  processes: [],
});

export const GardenUiSetDef = UiSetDef.define({
  name: 'gardenUi',
  label: 'Экраны огорода',
  description: 'Модуль пакета и карточка приложения.',
  app: GardenAppDef,
  modules: [TasksUiModuleDef, GardenUiModuleDef],
});

export const GardenUiAppDef = UiAppDef.define({
  name: 'gardenBot',
  label: 'Бот огорода',
  description: 'Все сторис пакета.',
  set: GardenUiSetDef,
  channel: 'stub-channel',
  stories: [
    ViewMyTasksStoryDef,
    HandleTaskStoryDef,
    ViewAuthoredTasksStoryDef,
    GiveTaskStoryDef,
    ViewBedStoryDef,
  ],
  notifications: [
    TaskOpenedNotificationDef,
    TaskSettledNotificationDef,
    TaskRefusedNotificationDef,
  ],
  entries: {
    start: {
      label: 'На мне',
      description: 'Что ждёт меня.',
      address: MyTasksScreenDef.at({}),
    },
  },
});

export const codeModules = (logger: MemoryLogger) => [
  tasksCodes({ app: APP, logger }),
  CodeLoaders.of(GardenUiModuleDef, [
    CodeLoader.plug(WaterPlugDef, async () => new WaterPlugCode()),
    CodeLoader.screen(BedScreenDef, async () => new BedScreenCode()),
  ]),
];

const viewModules = () => [
  tasksChatViews,
  ChatViews.of(GardenUiModuleDef, [
    ScreenPresenter.of(BedScreenDef, {
      render: (_, kit) => kit.message('Грядка'),
    }),
  ]),
];

/** Чьи экраны видит человек; нет — экраны пакета и карточка огорода. */
const GARDEN = {
  app: GardenUiAppDef,
  set: GardenUiSetDef,
  codes: codeModules,
  views: viewModules,
};

export const gardenCodes = (logger = new MemoryLogger()) =>
  AppCodeLoaders.ofSet(GardenUiSetDef, codeModules(logger));

export const gardenViews = () =>
  AppChatViews.ofSet(GardenUiSetDef, viewModules());

export const CONTEXT = {
  locale: 'ru-RU',
  timeZone: 'Asia/Oral',
  delegate: false,
  readOnly: false,
};

/** Отказ, каким его видит экран: через провод. */
export const refusal = (error: DomainError) => err(ErrorDef.serialize(error));

/** Отказ «polis не ответил», как его отдаёт транспорт. */
export const down = () =>
  refusal(CoreErrors.SERVICE_UNAVAILABLE.make({ service: 'projects' }));

/** Отказ сервиса новее приложения: этого кода оно не знает. */
export const unknown = () =>
  refusal(
    CoreErrors.SERVICE_REFUSED.make({ service: 'projects', code: 'TASK_NEW' }),
  );

/** Ключ отправки занят: другим входом или первой попыткой, она ещё идёт. */
export const taken = (reason: 'input' | 'in_progress') =>
  refusal(CoreErrors.REQUEST_CONFLICT.make({ requestId: 'r-1', reason }));

/** На «Итоге» вернуться к последнему полю и написать иначе. */
export const rewrite = async (chat: GardenChat, text: string) => {
  await chat.press('◀️ Пред.');
  await chat.say(text);
};

/** Слова с днём, как их отдаёт polis. */
export const said = (text: string, day = 28) => ({ text, at: dec(day) });

const codec = new AddressCodec(GardenUiSetDef);

/** Адрес, каким его несёт беседа. */
export const json = (address: Address) => codec.encode(address);

type Address = Parameters<RuntimeKit['runtime']['open']>[0];

type Ui = {
  readonly app: ConstructorParameters<typeof Conversations>[0]['app'];
  readonly set: Parameters<typeof AppCodeLoaders.ofSet>[0];
  readonly codes: (logger: MemoryLogger) => readonly CodeLoaders[];
  readonly views: () => readonly ChatViews[];
};

/** Человек перед экраном: видит текст с кнопками и нажимает. */
export class Garden {
  readonly log = new MemoryLogger();
  readonly kit: RuntimeKit;

  private readonly subject: { readonly uuid: string };

  constructor(
    { personId }: { personId: string } = IVAN,
    private readonly ui: Ui = GARDEN,
  ) {
    this.kit = new RuntimeKit(AppCodeLoaders.ofSet(ui.set, ui.codes(this.log)));
    this.subject = { uuid: personId };
    this.kit.ucs.answer(
      ExternalListPolisesUcDef,
      ok([
        listed(POLIS, { ownerApp: APP }),
        listed(SCHOOL, { ownerApp: 'school' }),
        listed(NOBODYS),
      ]),
    );
  }

  async open(address: Address) {
    const { kit } = this;
    const shown = await kit.runtime.open(
      address,
      RuntimeKit.options({ ...CONTEXT, subject: this.subject }),
    );
    const composer = new ScreenComposer(
      AppChatViews.ofSet(this.ui.set, this.ui.views()),
      MemoryMessenger.editing().capabilities,
    );
    const look = () => {
      const { messages } = composer.compose(shown.view(), false);
      return {
        text: messages.map(({ text }) => PlainText.of(text)).join('\n---\n'),
        labels: messages.at(-1)?.options.map(({ label }) => label) ?? [],
      };
    };
    /** Жирные куски текста, по порядку. */
    const bold = () =>
      composer
        .compose(shown.view(), false)
        .messages.flatMap(({ text }) => text)
        .filter(({ styles }) => styles.includes('bold'))
        .map(({ text }) => text);
    const act = (action: string, input: unknown = {}, confirmed = true) =>
      shown.act({
        action,
        input,
        confirmed,
        revision: shown.view().revision,
        trace: requestTrace(`r-${action}`),
      });
    return { shown, look, bold, act };
  }
}

const PEER = 'chat';

/** Человек в беседе с ботом: жмёт кнопки, пишет слова, видит последнее сообщение. */
export class GardenChat {
  readonly ucs = new Garden().kit.ucs;

  private readonly address: AddressCodec;
  private readonly messenger = MemoryMessenger.editing();
  private readonly conversations: Conversations<{ readonly uuid: string }>;
  private signals = 0;

  constructor({ personId }: { personId: string } = IVAN, ui: Ui = GARDEN) {
    this.address = new AddressCodec(ui.set);
    const logger = new MemoryLogger();
    const callers = {
      resolve: async (uuid: string) => ok(new UserCaller({ uuid })),
    };
    this.conversations = new Conversations({
      app: ui.app,
      codes: AppCodeLoaders.of(ui.app, ui.codes(logger)),
      views: AppChatViews.of(ui.app, ui.views()),
      server: new UiServer({
        set: ui.set,
        dispatch: {
          dispatch: ({ module, uc, input, trace }) =>
            this.ucs.call({
              module: module.name,
              uc: uc.name,
              input,
              requestId: trace.clientRequestId ?? crypto.randomUUID(),
            }),
        },
        context: { bus: new InProcEventBus(logger), logger },
      }),
      observer: new MemoryUiObserver(),
      messenger: this.messenger,
      store: new MemoryConversationStore(),
      logger,
      people: async () => personId,
      peers: async () => PEER,
      callers,
      places: { place: async () => CONTEXT },
    });
  }

  open(address: Address) {
    return this.signal({
      kind: 'open',
      address: this.address.encode(address),
    });
  }

  say(text: string) {
    return this.signal({ kind: 'text', text });
  }

  press(label: string) {
    const option = this.last().options.find((one) => one.label === label);
    if (option === undefined) {
      throw new Error(`кнопки «${label}» нет: ${this.labels().join(', ')}`);
    }
    return this.signal({ kind: 'press', ref: option.ref, press: label });
  }

  /** Команда возврата: кнопки «Назад» на экране может и не быть. */
  back() {
    return this.signal({ kind: 'back' });
  }

  text(): string {
    return PlainText.of(this.last().text);
  }

  labels(): string[] {
    return this.last().options.map(({ label }) => label);
  }

  /**
   * polis исполнил, а ответ потерялся; повтор с тем же ключом он узнаёт и
   * отвечает прежним «готово», а на другой вход — что ключ уже занят. Новый
   * ключ — ответ теряется снова.
   */
  loseAnswer(uc: AnyUseCaseDef, run: () => void, answer: object = {}) {
    const known = new Map<string, string>();
    this.ucs.answer(uc, (call) => {
      if (!('requestId' in call)) throw new Error('вызов без ключа');
      const { requestId } = call;
      const input = JSON.stringify(call.input);
      const first = known.get(requestId);
      if (first === input) return ok(answer);
      if (first !== undefined) return taken('input');
      known.set(requestId, input);
      run();
      return down();
    });
  }

  private last() {
    const line = this.messenger.chat(PEER).at(-1);
    if (line === undefined) throw new Error('бот молчит');
    return line.message;
  }

  private signal(signal: Said): Promise<void> {
    this.signals += 1;
    const head = { id: `s-${this.signals}`, peer: PEER, sender: 'sender' };
    return this.conversations.receive({ ...head, ...signal });
  }
}

type Said =
  | { readonly kind: 'back' }
  | { readonly kind: 'open'; readonly address: ReturnType<typeof json> }
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'press'; readonly ref: string; readonly press: string };

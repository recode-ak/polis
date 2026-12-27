import { ExternalPolisModuleDef } from '@polis/domain/polis/contract';
import {
  ExternalAcceptStageUcDef,
  type ExternalGetTaskUcDef,
  type ExternalListPersonTasksUcDef,
  ExternalProjectsModuleDef,
} from '@polis/domain/projects/contract';
import {
  AppDef,
  CoreErrors,
  type DomainError,
  ErrorDef,
  err,
  type OutputOf,
  ok,
} from 'dmg-core';
import { testUuid } from 'dmg-core/testing';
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
  PlainText,
  ScreenComposer,
  ScreenPresenter,
} from 'dmg-ui/chat-ui';
import { MemoryMessenger } from 'dmg-ui/chat-ui/testing';
import { RuntimeKit, requestTrace } from 'dmg-ui/testing/fixtures';
import * as v from 'valibot';
import {
  GiveTaskStoryDef,
  HandleTaskStoryDef,
  MyTasksScreenDef,
  TaskKindSocketDef,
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
export const id = (name: string) => testUuid(`task-${name}`);

/** Полдень UTC дня декабря 2026. */
export const dec = (day: number) => Date.UTC(2026, 11, day, 12);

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
    lines: ['Сухо второй день', 'Дождя не будет'],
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

  /** Грядки «сделано» уже нет: решать нечего. */
  override async load({
    given,
  }: PlugLoadContext<typeof WaterPlugDef>): Promise<
    PlugLoaded<typeof WaterPlugDef> | undefined
  > {
    const { bed } = given.refs;
    if (bed === undefined || bed.startsWith('сделано')) return undefined;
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
  entries: {
    start: {
      label: 'Мои задачи',
      description: 'Что ждёт меня.',
      address: MyTasksScreenDef.at({}),
    },
  },
});

export const gardenCodes = () =>
  AppCodeLoaders.ofSet(GardenUiSetDef, [
    tasksCodes({ app: APP }),
    CodeLoaders.of(GardenUiModuleDef, [
      CodeLoader.plug(WaterPlugDef, async () => new WaterPlugCode()),
      CodeLoader.screen(BedScreenDef, async () => new BedScreenCode()),
    ]),
  ]);

export const gardenViews = () =>
  AppChatViews.ofSet(GardenUiSetDef, [
    tasksChatViews,
    ChatViews.of(GardenUiModuleDef, [
      ScreenPresenter.of(BedScreenDef, {
        render: (_, kit) => kit.message('Грядка'),
      }),
    ]),
  ]);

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

/** Слова с днём, как их отдаёт polis. */
export const said = (text: string, day = 28) => ({ text, at: dec(day) });

const codec = new AddressCodec(GardenUiSetDef);

/** Адрес, каким его несёт беседа. */
export const json = (address: Address) => codec.encode(address);

type Address = Parameters<RuntimeKit['runtime']['open']>[0];

/** Человек перед экраном: видит текст с кнопками и нажимает. */
export class Garden {
  readonly kit = new RuntimeKit(gardenCodes());

  private readonly subject: { readonly uuid: string };

  constructor({ personId }: { personId: string } = IVAN) {
    this.subject = { uuid: personId };
  }

  async open(address: Address) {
    const { kit } = this;
    const shown = await kit.runtime.open(
      address,
      RuntimeKit.options({ ...CONTEXT, subject: this.subject }),
    );
    const composer = new ScreenComposer(
      gardenViews(),
      MemoryMessenger.editing().capabilities,
    );
    const look = () => {
      const { messages } = composer.compose(shown.view(), false);
      return {
        text: messages.map(({ text }) => PlainText.of(text)).join('\n---\n'),
        labels: messages.at(-1)?.options.map(({ label }) => label) ?? [],
      };
    };
    const act = (action: string, input: unknown = {}, confirmed = true) =>
      shown.act({
        action,
        input,
        confirmed,
        revision: shown.view().revision,
        trace: requestTrace(`r-${action}`),
      });
    return { shown, look, act };
  }
}

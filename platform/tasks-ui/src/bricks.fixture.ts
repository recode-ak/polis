import {
  ExternalGetParticipantsUcDef,
  ExternalGetPolisUcDef,
  ExternalListPolisesUcDef,
  PolisErrors,
} from '@polis/domain/polis/contract';
import {
  ExternalCancelTaskUcDef,
  ExternalCompleteTaskUcDef,
  ExternalCreateTaskUcDef,
  ExternalDeclineTaskUcDef,
  ExternalGetTaskUcDef,
  ExternalListPersonTasksUcDef,
  ExternalTakeTaskUcDef,
  TaskErrors,
} from '@polis/domain/projects/contract';
import {
  CoreErrors,
  type DomainError,
  F,
  type OutputOf,
  ok,
  type Result,
} from 'dmg-core';
import { testUuid } from 'dmg-core/testing';
import {
  type ActionSteps,
  type AnyScreenDef,
  Availability,
  type AvailabilityFns,
  CodeLoader,
  CodeLoaders,
  type DataOf,
  type LoadContext,
  ScreenCode,
  ScreenDef,
  StoryDef,
  UiAppDef,
  UiModuleDef,
  UiSetDef,
} from 'dmg-ui';
import { ChatViews, ScreenPresenter, TextBuilder } from 'dmg-ui/chat-ui';
import * as v from 'valibot';
import {
  appendFacts,
  OwnTasks,
  TaskFactsVo,
  TaskPlaces,
  TaskRefusals,
  TaskWords,
  taskActions,
} from './index';
import { APP, GardenAppDef } from './tasks-ui.fixture';

// Приложение со своими экранами: заготовки в нём нет, только кирпичи. Из него
// же пример в docs/guides/connect-screens.md: меняешь здесь — поправь и там.

type Subject = { readonly uuid: string };

const text = (about: string) => v.pipe(v.string(), v.description(about));
const flag = (about: string) => v.pipe(v.boolean(), v.description(about));
const taskId = F.uuid('задачи');
const shown = (fits: boolean) =>
  fits ? Availability.yes() : Availability.hidden();

/** Дела: свои задачи и поручения двумя списками или одна, по ссылке. */
export const DeedsScreenDef = ScreenDef.define({
  name: 'deeds',
  label: 'Дела',
  description: 'Что ждёт человека.',
  params: v.strictObject({ taskId: v.optional(taskId) }),
  reads: [ExternalListPersonTasksUcDef, ExternalListPolisesUcDef],
  data: v.object({
    gone: flag('Задача по ссылке больше не ждёт'),
    ofApp: v.pipe(v.array(text('Дело')), v.description('Свои задачи')),
    errands: v.pipe(
      v.array(
        v.object({ taskId, text: text('Что сделать'), facts: TaskFactsVo }),
      ),
      v.description('Поручения людей'),
    ),
  }),
  actions: {
    open: {
      label: 'Открыть',
      description: 'Поручение целиком.',
      input: v.object({ taskId }),
      row: { list: 'errands', key: 'taskId', label: 'text' },
      to: (): readonly AnyScreenDef[] => [ErrandScreenDef],
    },
    give: {
      label: 'Поручить',
      description: 'Поставить задачу.',
      to: (): readonly AnyScreenDef[] => [GiveScreenDef],
    },
  },
  exits: {},
  catches: [CoreErrors.SERVICE_UNAVAILABLE, CoreErrors.SERVICE_REFUSED],
  examples: {
    empty: {
      label: 'Пусто',
      description: 'Ничего не ждёт.',
      params: {},
      data: { gone: false, ofApp: [], errands: [] },
    },
  },
});

class DeedsScreenCode extends ScreenCode<typeof DeedsScreenDef, Subject> {
  override readonly actions: Partial<
    ActionSteps<typeof DeedsScreenDef, Subject>
  > = {
    open: { done: ({ input }) => ErrandScreenDef.at(input) },
    give: { done: () => GiveScreenDef.at({}) },
  };

  override readonly availability: Partial<
    AvailabilityFns<typeof DeedsScreenDef, Subject>
  > = { open: ({ data }) => shown(data.errands.length > 0) };

  override async load({
    params,
    read,
    context,
  }: LoadContext<typeof DeedsScreenDef, Subject>): Promise<
    Result<DataOf<typeof DeedsScreenDef>, DomainError>
  > {
    const personId = context.subject?.uuid;
    if (personId === undefined) {
      return ok({ gone: false, ofApp: [], errands: [] });
    }
    const [tasks, polises] = await Promise.all([
      read(ExternalListPersonTasksUcDef, { personId }),
      read(ExternalListPolisesUcDef, {}),
    ]);
    if (!tasks.ok) return tasks;
    if (!polises.ok) return polises;

    const own = new OwnTasks(APP, polises.value);
    const words = new TaskWords({ timeZone: context.timeZone, personId });
    const linked =
      params.taskId === undefined
        ? undefined
        : own.find(tasks.value, { taskId: params.taskId });
    const { ofApp, errands } = own.apart(linked ? [linked] : tasks.value);
    return ok({
      gone: params.taskId !== undefined && linked === undefined,
      ofApp: ofApp.map((task) => task.text),
      errands: errands.map((task) => ({
        taskId: task.taskId,
        text: task.text,
        facts: [...words.errand(task), words.waits(task)],
      })),
    });
  }
}

const DeedsView = ScreenPresenter.of(DeedsScreenDef, {
  caught: TaskRefusals.read,
  render: ({ data }, kit) => {
    if (data === undefined) return kit.message(DeedsScreenDef.label);
    const said = new TextBuilder().bold(DeedsScreenDef.label);
    if (data.gone) said.paragraph().text('Эта задача больше не ждёт.');
    for (const one of data.ofApp) said.paragraph().text(one);
    for (const one of data.errands) {
      appendFacts(said.paragraph().bold(one.text).line(), one.facts);
    }
    return kit.message(said.build(), kit.options);
  },
});

const reason = {
  name: 'reason',
  meaning: { label: 'Почему', hint: 'Увидят все' },
} as const;

/** Поручение: одна кнопка отказа, а что она закроет задачу — сказано в тексте. */
export const ErrandScreenDef = ScreenDef.define({
  name: 'errand',
  label: 'Поручение',
  description: 'Что поручено и что с этим сделать.',
  params: v.strictObject({ taskId }),
  reads: [ExternalGetTaskUcDef, ExternalListPolisesUcDef],
  data: v.object({
    text: text('Что сделать'),
    state: text('Состояние'),
    facts: TaskFactsVo,
    can: v.object({
      take: flag('Взять'),
      complete: flag('Выполнить'),
      decline: flag('Отказаться'),
      declineCloses: flag('Отказ закроет задачу'),
      cancel: flag('Отменить'),
    }),
  }),
  actions: {
    take: {
      label: 'Беру',
      description: 'Взять себе.',
      uc: ExternalTakeTaskUcDef,
    },
    complete: {
      label: 'Готово',
      description: 'Закрыть сделанной.',
      uc: ExternalCompleteTaskUcDef,
    },
    decline: {
      label: 'Не могу',
      description: 'Отказаться.',
      uc: ExternalDeclineTaskUcDef,
      fields: [reason],
    },
    cancel: {
      label: 'Уже не нужно',
      description: 'Отменить своё поручение.',
      uc: ExternalCancelTaskUcDef,
      fields: [reason],
    },
  },
  exits: {},
  catches: [
    CoreErrors.SERVICE_UNAVAILABLE,
    CoreErrors.ACCESS_DENIED,
    PolisErrors.OWNER_APP_OTHER,
    TaskErrors.NOT_FOUND,
    TaskErrors.CLOSED,
    TaskErrors.TAKEN,
    TaskErrors.ALREADY_DECLINED,
  ],
  examples: {
    mine: {
      label: 'В работе',
      description: 'Смотрит исполнитель.',
      params: { taskId: testUuid('example') },
      data: {
        text: 'Полить укроп',
        state: 'В работе',
        facts: [{ label: 'Срок', text: '30 дек.' }],
        can: {
          take: false,
          complete: true,
          decline: true,
          declineCloses: true,
          cancel: false,
        },
      },
    },
  },
});

type Errand = LoadContext<typeof ErrandScreenDef, Subject>;
type Asked = { readonly params: { readonly taskId: string } };
type Why = Asked & { readonly input: { readonly reason: string } };

const again = { done: ({ params }: Asked) => ErrandScreenDef.at(params) };
const why = ({ params, input }: Why) => ({ ...params, ...input });

class ErrandScreenCode extends ScreenCode<typeof ErrandScreenDef, Subject> {
  override readonly actions: Partial<
    ActionSteps<typeof ErrandScreenDef, Subject>
  > = {
    take: { command: ({ params }) => params, ...again },
    complete: { command: ({ params }) => params, ...again },
    decline: { command: why, ...again },
    cancel: { command: why, ...again },
  };

  override readonly availability: Partial<
    AvailabilityFns<typeof ErrandScreenDef, Subject>
  > = {
    take: ({ data }) => shown(data.can.take),
    complete: ({ data }) => shown(data.can.complete),
    decline: ({ data }) => shown(data.can.decline),
    cancel: ({ data }) => shown(data.can.cancel),
  };

  override async load({
    params,
    read,
    context,
  }: Errand): Promise<Result<DataOf<typeof ErrandScreenDef>, DomainError>> {
    const [found, polises] = await Promise.all([
      read(ExternalGetTaskUcDef, params),
      read(ExternalListPolisesUcDef, {}),
    ]);
    if (!found.ok) return found;
    if (!polises.ok) return polises;

    const task = found.value;
    if (!new OwnTasks(APP, polises.value).has(task)) {
      return TaskErrors.NOT_FOUND.err(params);
    }
    const personId = context.subject?.uuid;
    const words = new TaskWords({ timeZone: context.timeZone, personId });
    return ok({
      text: task.text,
      state: words.state(task),
      facts: words.facts(task),
      can: taskActions(task, personId),
    });
  }
}

const ErrandView = ScreenPresenter.of(ErrandScreenDef, {
  caught: TaskRefusals.decide,
  render: ({ data }, kit) => {
    if (data === undefined) return kit.message(ErrandScreenDef.label);
    const said = new TextBuilder().bold(data.text).line();
    appendFacts(said.text(data.state).paragraph(), data.facts);
    if (data.can.declineCloses) {
      said.paragraph().text('Откажешься — задача закроется.');
    }
    return kit.message(said.build(), kit.options);
  },
});

const Named = (about: string) =>
  v.object({ id: F.uuid(about), name: text('Имя') });
const NamedList = (about: string) =>
  v.pipe(v.array(Named(about)), v.description('Из кого выбрать'));

/** Поручить одному: где, кому, что. Id задачи живёт в адресе. */
export const GiveScreenDef = ScreenDef.define({
  name: 'give',
  label: 'Поручить',
  description: 'Где, кому и что.',
  params: v.strictObject({
    polisId: v.optional(F.uuid('полиса')),
    personId: v.optional(F.uuid('человека')),
    taskId: v.optional(taskId),
  }),
  reads: [
    ExternalListPolisesUcDef,
    ExternalGetPolisUcDef,
    ExternalGetParticipantsUcDef,
  ],
  data: v.object({
    places: NamedList('полиса'),
    people: NamedList('человека'),
    ready: flag('Кому — выбрано'),
  }),
  actions: {
    where: {
      label: 'Где',
      description: 'Выбрать полис.',
      input: v.object({ id: F.uuid('полиса') }),
      row: { list: 'places', key: 'id', label: 'name' },
    },
    whom: {
      label: 'Кому',
      description: 'Выбрать человека.',
      input: v.object({ id: F.uuid('человека') }),
      row: { list: 'people', key: 'id', label: 'name' },
    },
    give: {
      label: 'Поручить',
      description: 'Поставить задачу.',
      uc: ExternalCreateTaskUcDef,
      fields: [{ name: 'text', meaning: { label: 'Что сделать' } }],
      to: (): readonly AnyScreenDef[] => [ErrandScreenDef],
    },
  },
  exits: {},
  catches: [
    CoreErrors.SERVICE_UNAVAILABLE,
    CoreErrors.ACCESS_DENIED,
    PolisErrors.NOT_FOUND,
    PolisErrors.CLOSED,
    PolisErrors.OWNER_APP_OTHER,
    TaskErrors.ID_TAKEN,
    TaskErrors.PERSON_NOT_HERE,
  ],
  examples: {
    nowhere: {
      label: 'Негде',
      description: 'Полисов у человека нет.',
      params: {},
      data: { places: [], people: [], ready: false },
    },
  },
});

type Give = LoadContext<typeof GiveScreenDef, Subject>;
type GiveData = DataOf<typeof GiveScreenDef>;

class GiveScreenCode extends ScreenCode<typeof GiveScreenDef, Subject> {
  override readonly actions: Partial<
    ActionSteps<typeof GiveScreenDef, Subject>
  > = {
    where: { done: ({ input }) => GiveScreenDef.at({ polisId: input.id }) },
    whom: {
      done: ({ params, input }) =>
        GiveScreenDef.at({
          ...params,
          personId: input.id,
          taskId: crypto.randomUUID(),
        }),
    },
    give: {
      command: ({ params: { polisId = '', personId, taskId }, input }) => ({
        taskId,
        polisId,
        assigneeId: personId,
        text: input.text,
      }),
      done: (_, { taskId }) => ErrandScreenDef.at({ taskId }),
    },
  };

  override readonly availability: Partial<
    AvailabilityFns<typeof GiveScreenDef, Subject>
  > = {
    where: ({ data }) => shown(data.places.length > 0),
    whom: ({ data }) => shown(data.people.length > 0),
    give: ({ data }) => shown(data.ready),
  };

  override async load({
    params,
    read,
    context,
  }: Give): Promise<Result<GiveData, DomainError>> {
    const personId = context.subject?.uuid;
    if (personId === undefined) {
      return ok({ places: [], people: [], ready: false });
    }
    const places = new TaskPlaces({ app: APP, personId });
    return params.polisId === undefined
      ? this.where(read, places)
      : this.whom(read, places, { ...params, polisId: params.polisId });
  }

  private async where(
    read: Give['read'],
    places: TaskPlaces,
  ): Promise<Result<GiveData, DomainError>> {
    const listed = await read(ExternalListPolisesUcDef, {});
    if (!listed.ok) return listed;
    const polises: OutputOf<typeof ExternalGetPolisUcDef>[] = [];
    for (const polisId of places.toRead(listed.value)) {
      const one = await read(ExternalGetPolisUcDef, { polisId, nested: true });
      if (!one.ok) return one;
      polises.push(one.value);
    }
    const rows = places
      .where(polises)
      .map(({ polisId, name }) => ({ id: polisId, name }));
    return ok({ places: rows, people: [], ready: false });
  }

  private async whom(
    read: Give['read'],
    places: TaskPlaces,
    { polisId, personId }: { polisId: string; personId?: string | undefined },
  ): Promise<Result<GiveData, DomainError>> {
    const [polis, joined] = await Promise.all([
      read(ExternalGetPolisUcDef, { polisId }),
      read(ExternalGetParticipantsUcDef, { polisId }),
    ]);
    if (!polis.ok) return polis;
    if (!joined.ok) return joined;
    const people = places.people(polis.value, joined.value);
    if (people === undefined) return PolisErrors.NOT_FOUND.err({ polisId });
    return ok({
      places: [],
      people: people.map((one) => ({ id: one.personId, name: one.name })),
      ready: people.some((one) => one.personId === personId),
    });
  }
}

const GiveView = ScreenPresenter.of(GiveScreenDef, {
  caught: TaskRefusals.give,
  render: (_, kit) => kit.message(GiveScreenDef.label, kit.options),
});

const DoDeedsStoryDef = StoryDef.define({
  name: 'doDeeds',
  label: 'Дела',
  description: 'Человек разбирает дела и поручает свои.',
  callers: ['user'],
  goal: 'чтобы дела двигались',
  start: DeedsScreenDef,
  screens: [DeedsScreenDef, ErrandScreenDef, GiveScreenDef],
  outcomes: {},
});

const DeedsUiModuleDef = UiModuleDef.define({
  name: 'deeds',
  label: 'Дела',
  description: 'Свои экраны приложения о задачах.',
  screens: [DeedsScreenDef, ErrandScreenDef, GiveScreenDef],
  stories: [DoDeedsStoryDef],
});

/** Модуля пакета здесь нет. */
const DeedsUiSetDef = UiSetDef.define({
  name: 'deedsUi',
  label: 'Экраны огорода',
  description: 'Только свои экраны.',
  app: GardenAppDef,
  modules: [DeedsUiModuleDef],
});

const DeedsUiAppDef = UiAppDef.define({
  name: 'deedsBot',
  label: 'Бот огорода',
  description: 'Дела и поручения.',
  set: DeedsUiSetDef,
  channel: 'stub-channel',
  stories: [DoDeedsStoryDef],
  entries: {
    start: {
      label: 'Дела',
      description: 'Что ждёт меня.',
      address: DeedsScreenDef.at({}),
    },
  },
});

/** Экраны этого приложения для `Garden` и `GardenChat`. */
export const DEEDS = {
  app: DeedsUiAppDef,
  set: DeedsUiSetDef,
  codes: () => [
    CodeLoaders.of(DeedsUiModuleDef, [
      CodeLoader.screen(DeedsScreenDef, async () => new DeedsScreenCode()),
      CodeLoader.screen(ErrandScreenDef, async () => new ErrandScreenCode()),
      CodeLoader.screen(GiveScreenDef, async () => new GiveScreenCode()),
    ]),
  ],
  views: () => [
    ChatViews.of(DeedsUiModuleDef, [DeedsView, ErrandView, GiveView]),
  ],
};

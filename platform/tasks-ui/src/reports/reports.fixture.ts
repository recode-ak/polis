import {
  ExternalGetPolisUcDef,
  ExternalListPersonParticipationsUcDef,
  ExternalListPolisesUcDef,
  ExternalPolisModuleDef,
  PolisErrors,
} from '@polis/domain/polis/contract';
import {
  ExternalListProjectsUcDef,
  ExternalProjectsModuleDef,
} from '@polis/domain/projects/contract';
import {
  ExternalListPersonReportsUcDef,
  ExternalReportsModuleDef,
} from '@polis/domain/reports/contract';
import { AppDef, type OutputOf, ok } from 'dmg-core';
import type { MemoryLogger } from 'dmg-core/testing';
import { testUuid } from 'dmg-core/testing';
import { AddressCodec, UiAppDef, UiSetDef } from 'dmg-ui';
import {
  AuthoredTasksScreenDef,
  GiveTaskStoryDef,
  HandleTaskStoryDef,
  MyReportsScreenDef,
  MyTasksScreenDef,
  RecordDoneStoryDef,
  ReportsUiModuleDef,
  reportsChatViews,
  reportsCodes,
  TasksUiModuleDef,
  tasksChatViews,
  tasksCodes,
  ViewAuthoredTasksStoryDef,
  ViewMyTasksStoryDef,
} from '../index';
import {
  APP,
  dec,
  type Garden,
  IVAN,
  listed,
  POLIS,
  type polis,
  VERA,
} from '../tasks-ui.fixture';

// Приложение, которое подключило и «Отчётность»; из него же пример в
// docs/guides/connect-screens.md: меняешь здесь — поправь и там.

const DoneAppDef = AppDef.define({
  name: APP,
  label: 'Огород',
  description: 'Учебное приложение с задачами и отчётами open-polis.',
  modules: [
    ExternalPolisModuleDef,
    ExternalProjectsModuleDef,
    ExternalReportsModuleDef,
  ],
  processes: [],
});

export const DoneUiSetDef = UiSetDef.define({
  name: 'doneUi',
  label: 'Экраны огорода',
  description: 'Оба модуля пакета.',
  app: DoneAppDef,
  modules: [TasksUiModuleDef, ReportsUiModuleDef],
});

export const DoneUiAppDef = UiAppDef.define({
  name: 'doneBot',
  label: 'Бот огорода',
  description: 'Задачи и сделанное.',
  set: DoneUiSetDef,
  channel: 'stub-channel',
  stories: [
    ViewMyTasksStoryDef,
    HandleTaskStoryDef,
    ViewAuthoredTasksStoryDef,
    GiveTaskStoryDef,
    RecordDoneStoryDef,
  ],
  entries: {
    start: {
      label: 'На мне',
      description: 'Что ждёт меня.',
      address: MyTasksScreenDef.at({}),
    },
    authored: {
      label: 'Я поручил',
      description: 'Что поручил я.',
      address: AuthoredTasksScreenDef.at({}),
    },
    done: {
      label: 'Сделано мной',
      description: 'Мои записи.',
      address: MyReportsScreenDef.at({}),
    },
  },
});

const codec = new AddressCodec(DoneUiSetDef);

/** Адрес, каким его несёт беседа. */
export const json = (address: Parameters<AddressCodec['encode']>[0]) =>
  codec.encode(address);

/** Куда привело нажатие: сверяй целиком, лишний параметр — тоже ошибка. */
export const went = (answer: unknown) =>
  (answer as { readonly address?: unknown }).address;

/** Экраны этого приложения для `Garden` и `GardenChat`. */
export const DONE = {
  app: DoneUiAppDef,
  set: DoneUiSetDef,
  codes: (logger: MemoryLogger) => [
    tasksCodes({ app: APP, logger }),
    reportsCodes({ app: APP }),
  ],
  views: () => [tasksChatViews, reportsChatViews],
};

export type Entry = OutputOf<
  typeof ExternalListPersonReportsUcDef
>['entries'][number];
type Joined = OutputOf<typeof ExternalListPersonParticipationsUcDef>[number];
export type Goal = OutputOf<typeof ExternalListProjectsUcDef>[number];
type Polis = ReturnType<typeof polis>;
type Ucs = Garden['kit']['ucs'];

export const reportId = (name: string) => testUuid(`report-${name}`);

/** Отчёт Ивана о себе за день декабря, в «Бюро» приложения. */
export const report = (
  name: string,
  day = 27,
  over: Partial<Entry> = {},
): Entry => ({
  kind: 'report',
  id: reportId(name),
  day: `2026-12-${String(day).padStart(2, '0')}`,
  at: dec(day),
  person: IVAN,
  by: IVAN,
  polis: POLIS,
  words: { text: name, at: dec(day) },
  ...over,
});

/** Он же, но стёрт. */
export const erased = (name: string, day = 27): Entry => {
  const { words: _, ...rest } = report(name, day);
  return { ...rest, erasedAt: dec(day) };
};

/** Открытая цель полиса. */
export const goal = (name: string, over: Partial<Goal> = {}): Goal => ({
  projectId: testUuid(`goal-${name}`),
  name,
  manager: VERA,
  managerLeft: false,
  state: 'open',
  dueMoves: 0,
  progress: {
    accepted: 0,
    total: 0,
    submitted: 0,
    started: 0,
    addedAfterStart: 0,
    removed: 0,
    split: 0,
    dueMoves: 0,
  },
  ...over,
});

const came = { at: dec(2), how: 'joined' } as const;

/** Участие в полисе; `gone` — уже ушёл. */
export const takesPart = (one: Polis, gone = false): Joined => ({
  polis: { polisId: one.polisId, name: one.name, kind: one.kind },
  periods: [
    {
      periodId: testUuid(`период-${one.name}`),
      came,
      ...(gone ? { gone: { at: dec(3), how: 'left' } } : {}),
    },
  ],
});

type World = {
  readonly polises: readonly Polis[];
  readonly joined?: readonly Joined[];
  /** Цели по имени полиса. */
  readonly goals?: Readonly<Record<string, readonly Goal[]>>;
};

/** polis отвечает о местах: полисы со вложенными, участия, цели. */
export const places = (ucs: Ucs, { polises, joined = [], goals = {} }: World) =>
  ucs
    .answer(
      ExternalListPolisesUcDef,
      ok(
        polises.flatMap((one) => [
          listed(one),
          ...one.inside.map((own) => listed(own, { parentId: one.polisId })),
        ]),
      ),
    )
    .answer(ExternalGetPolisUcDef, ({ input }) => {
      const { polisId } = input as { polisId: string };
      const root = polises.find((one) => one.polisId === polisId);
      if (root !== undefined) return ok(root);
      const own = polises
        .flatMap(({ inside }) => inside)
        .find((one) => one.polisId === polisId);
      if (own === undefined) return PolisErrors.NOT_FOUND.err({ polisId });
      const { parentId: _, members = [], ...rest } = own;
      return ok({
        ...rest,
        members,
        inside: [],
        enrollmentOpen: false,
        since: dec(1),
        leader: VERA,
      });
    })
    .answer(ExternalListPersonParticipationsUcDef, ok([...joined]))
    .answer(ExternalListProjectsUcDef, ({ input }) => {
      const { polisId } = input as { polisId: string };
      const name = Object.keys(goals).find((one) => testUuid(one) === polisId);
      return ok([...(goals[name ?? ''] ?? [])]);
    });

/** polis помнит записи человека и отдаёт их по дням. */
export const records = (ucs: Ucs, entries: readonly Entry[]) =>
  ucs.answer(ExternalListPersonReportsUcDef, ({ input }) => {
    const { from, to } = input as { from: string; to: string };
    return ok({
      entries: entries.filter(({ day }) => from <= day && day <= to),
    });
  });

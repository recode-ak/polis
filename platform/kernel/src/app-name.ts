import { F } from 'dmg-core';
import type * as v from 'valibot';

/**
 * Приложения, которые знает polis. Имя вечно: по нему приложение узнаёт себя,
 * оно лежит в записях полисов. Меняется только подпись.
 */
const NAMES = ['polis', 'open-users', 'open-school', 'u7-dev'] as const;

/** Имя самого сервиса у шины: по нему приложения читают его вести. */
export const POLIS_APP = 'polis' satisfies (typeof NAMES)[number];

/** Имя приложения на входе действия: только из списка. */
export const AppName = F.picklist(NAMES, 'Имя приложения из списка');
export type AppName = v.InferOutput<typeof AppName>;

/** Как звать приложение людям. */
const LABELS: Readonly<Record<AppName, string>> = {
  polis: 'Open Polis',
  'open-users': 'Open Users',
  'open-school': 'Open School',
  'u7-dev': 'U7 Dev',
};

/** Список приложений: имена те же, что проверяет вход. */
export const APPS = NAMES.map((name) => ({ name, label: LABELS[name] }));

/** Каналом с этим именем подписывает запрос команда `polis`. */
const CLI = 'cli';

/**
 * Канал дел, которые агент ведёт с ноутбука по поручению человека: имя ставит
 * сервер приёма по адресу. Можно по нему меньше, чем хозяину.
 */
export const AGENT = 'agent';

/**
 * Можно ли из этого приложения менять полис, у которого назван хозяин: это он
 * и есть или пишет команда. Не назвавшее себя (`app` нет) — не хозяин.
 */
export const isLedFrom = (ownerApp: string, app: string | undefined): boolean =>
  app === ownerApp || app === CLI;

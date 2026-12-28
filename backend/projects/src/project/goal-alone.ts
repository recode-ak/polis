import { type Caller, CoreErrors, type Identified, ok } from 'dmg-core';
import type { ProjectAccess } from './project-access';

/** Кто ведёт управляющий полис, откуда запрос и свой ли у дела полис. */
type Led = Pick<ProjectAccess, 'sender'> & {
  /** Нет — это цель. */
  readonly ownPolisId: string | undefined;
};

/** За вызовом нет человека: приложение действует само. */
export const isAlone = (caller: Caller<Identified>): boolean =>
  caller.person() === undefined;

/**
 * Права без человека: приложению, которое ведёт полис, и только с целью (269).
 * Проект со своим полисом нельзя: его закрытие переводит людей в родителя.
 */
export const checkGoalAlone = ({
  sender: { ownerApp, app },
  ownPolisId,
}: Led) =>
  app !== undefined && app === ownerApp && ownPolisId === undefined
    ? ok()
    : CoreErrors.ACCESS_DENIED.err({
        rule: 'ownerAlone',
        denyMessage:
          'Без человека это может только приложение, которое ведёт полис, и только с целью: сделай это из него или от имени того, кто вправе.',
      });

/** Автор записи, когда приложение действует само: право уже проверено. */
export const authorAlone = (
  { sender: { app } }: Pick<ProjectAccess, 'sender'>,
  caller: Caller<Identified>,
): { readonly app: string } | undefined =>
  isAlone(caller) && app !== undefined ? { app } : undefined;

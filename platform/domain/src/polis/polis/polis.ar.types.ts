import type { Happened } from '@polis/kernel';
import type { Timestamp } from 'dmg-core';
import type { PolisKind } from './polis.state';

/** Место заведённого внутри: кто он и внутри кого. */
export type PolisPlace = {
  readonly kind: PolisKind;
  /** Имя — на день заведения: оно остаётся в записи. */
  readonly parent: { readonly polisId: string; readonly name: string };
};

/** Что называют, когда заводят полис. */
export type CreatePolis = {
  readonly uuid: string;
  readonly name: string;
  readonly description?: string;
  /** Руководитель: он же организатор и член с голосом. */
  readonly leaderId: string;
  /** Другие организаторы, сразу с голосом; повтор и руководитель не в счёт. */
  readonly organizerIds?: readonly string[];
  /** Зачем заводят. */
  readonly basis: string;
  /** Приложение, которое ведёт полис; нет — не назвали. */
  readonly ownerApp?: string;
  /** Прошлое переносят: когда завели на самом деле. */
  readonly happened?: Happened;
  /** Нет — компания, что стоит сама. */
  readonly place?: PolisPlace;
};

/** Действие организатора о человеке: кого касается и за что. */
export type MemberDecision = {
  readonly personId: string;
  readonly basis: string;
};

/** Приём: сразу с голосом или без него. */
export type AcceptMember = MemberDecision & { readonly voice: boolean };

/** Какое приложение ведёт полис и почему. */
export type OwnerAppDecision = {
  readonly ownerApp: string;
  readonly basis: string;
};

/** Кем полис станет, почему, внутри кого стоит и кто стоит прямо в нём. */
export type KindDecision = {
  readonly kind: PolisKind;
  readonly basis: string;
  readonly parent: { takesInside(kind: PolisKind): boolean };
  readonly inside: readonly {
    readonly polisId: string;
    readonly name: string;
    readonly kind: PolisKind;
  }[];
};

/** Исправление основания: номер записи, её слова сейчас и новые. */
export type BasisCorrection = {
  readonly record: number;
  /** Нет — у записи основания не бывает или его не назвали. */
  readonly was: string | undefined;
  readonly basis: string;
};

/** Кого добавляют в участники; причину человек называет по желанию. */
export type AddParticipant = {
  readonly personId: string;
  readonly periodId: string;
  readonly basis?: string;
  readonly happened?: Happened;
};

/** Какой период человек заканчивает сам; нет — открытый. */
export type LeaveParticipation = {
  readonly periodId?: string;
  readonly basis?: string;
  readonly happened?: Happened;
};

/**
 * Чьё участие прекращает организатор; период не назван — открытый. Причины нет
 * только у перенесённого: это держит вход операции.
 */
export type EndParticipation = LeaveParticipation & {
  readonly personId: string;
};

/** Итог участника — слова приложения. */
export type OutcomeDecision = {
  readonly personId: string;
  readonly outcome: string;
  readonly basis?: string;
  readonly happened?: Happened;
};

/** Начало или конец периода: когда, как и почему. */
export type ParticipantStep = {
  readonly at: Timestamp;
  readonly how: string;
  readonly basis?: string;
  readonly happened?: Happened;
};

/** Участник, и ушедший: периоды от старого к новому, итог сейчас. */
export type PolisParticipant = {
  readonly personId: string;
  readonly periods: readonly {
    readonly periodId: string;
    readonly came: ParticipantStep;
    /** Нет — участник сейчас. */
    readonly gone?: ParticipantStep;
  }[];
  readonly outcome?: {
    readonly text: string;
    readonly at: Timestamp;
    /** Человек; нет — назвало приложение `app`. */
    readonly by?: string;
    readonly app?: string;
    readonly happened?: Happened;
  };
};

/** Член компании: с какого дня, есть ли голос, организатор ли. */
export type PolisMember = {
  readonly personId: string;
  readonly since: Timestamp;
  readonly voice: boolean;
  /** День последнего получения; нет — голоса нет. */
  readonly voiceSince: Timestamp | undefined;
  /** С какого дня организатор; нет — не организатор. */
  readonly organizerSince: Timestamp | undefined;
};

/** Когда и почему полис закрыт. */
export type PolisEnd = {
  readonly at: Timestamp;
  readonly basis: string;
  readonly happened?: Happened;
};

/** Из какого родителя вошёл его организатор и почему; имя — на тот день. */
export type EnterPolis = {
  readonly from: { readonly polisId: string; readonly name: string };
  readonly basis: string;
};

/** Кого и откуда родитель берёт, когда полис внутри него закрывается. */
export type TakePeople = {
  readonly people: readonly MovedPerson[];
  /** Имя — на день перехода: оно остаётся в записи. */
  readonly from: { readonly polisId: string; readonly name: string };
  readonly basis: string;
};

/** Кто перешёл и с голосом ли. */
export type MovedPerson = {
  readonly personId: string;
  readonly voice: boolean;
};

/** Кто полис и внутри кого стоит. */
type PolisHeading = {
  readonly polisId: string;
  readonly name: string;
  readonly kind: PolisKind;
  /** Нет — стоит сам. */
  readonly parentId: string | undefined;
  /** Приложение-хозяин; нет — не назван. */
  readonly ownerApp: string | undefined;
  /** Нет — открыт. */
  readonly closed: PolisEnd | undefined;
};

/** Полис в списке. */
export type PolisSummary = PolisHeading & {
  /** Нет — имени не меняли. */
  readonly formerNames?: string[];
  readonly enrollmentOpen?: boolean;
  readonly since: Timestamp;
  readonly leaderId: string;
  readonly withVoice: number;
  readonly withoutVoice: number;
};

/** Действующее описание или путь к голосу: текст и с какого дня. */
export type PolisEdition = { readonly text: string; readonly since: Timestamp };

/** Полис сейчас: что действует и кто в нём. */
export type PolisDetails = PolisHeading & {
  /** Вступают ли сами; нет — набор закрыт. */
  readonly enrollmentOpen?: boolean;
  readonly description: PolisEdition | undefined;
  readonly since: Timestamp;
  /** Когда заведён на самом деле; нет — в день `since`. */
  readonly happened?: Happened;
  readonly leaderId: string;
  readonly voicePath: PolisEdition | undefined;
  readonly members: readonly PolisMember[];
};

/** Кто стоит прямо в полисе: кого он внутрь не берёт, того списка и нет. */
export type PolisLists = {
  readonly departments?: PolisListed[];
  readonly companies?: PolisListed[];
};

/** Вложенный полис в списке — под нынешним именем. */
export type PolisListed = { readonly polisId: string; readonly name: string };

/** Полис внутри другого; руководителя и членов нет — о людях не спрашивали. */
export type PolisInside = {
  readonly polisId: string;
  readonly name: string;
  readonly kind: PolisKind;
  readonly parentId: string;
  readonly ownerApp: string | undefined;
  readonly closed: PolisEnd | undefined;
  readonly leaderId?: string;
  readonly members?: readonly PolisMember[];
};

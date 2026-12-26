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

/** Исправление основания: номер записи, её слова сейчас и новые. */
export type BasisCorrection = {
  readonly record: number;
  /** Нет — у записи основания не бывает или его не назвали. */
  readonly was: string | undefined;
  readonly basis: string;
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

/** Кто полис и внутри кого стоит. */
type PolisHeading = {
  readonly polisId: string;
  readonly name: string;
  readonly kind: PolisKind;
  /** Нет — стоит сам. */
  readonly parentId: string | undefined;
  /** Приложение-хозяин; нет — не назван. */
  readonly ownerApp: string | undefined;
};

/** Полис в списке. */
export type PolisSummary = PolisHeading & {
  readonly since: Timestamp;
  readonly leaderId: string;
  readonly withVoice: number;
  readonly withoutVoice: number;
};

/** Действующее описание или путь к голосу: текст и с какого дня. */
export type PolisEdition = { readonly text: string; readonly since: Timestamp };

/** Полис сейчас: что действует и кто в нём. */
export type PolisDetails = PolisHeading & {
  readonly description: PolisEdition | undefined;
  readonly since: Timestamp;
  readonly leaderId: string;
  readonly voicePath: PolisEdition | undefined;
  readonly members: readonly PolisMember[];
};

/** Полис внутри другого; руководителя и членов нет — о людях не спрашивали. */
export type PolisInside = {
  readonly polisId: string;
  readonly name: string;
  readonly kind: PolisKind;
  readonly parentId: string;
  readonly ownerApp: string | undefined;
  readonly leaderId?: string;
  readonly members?: readonly PolisMember[];
};

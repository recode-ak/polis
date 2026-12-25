import type { Timestamp } from 'dmg-core';

/** Вход регистрации. */
export type CreatePolis = {
  readonly uuid: string;
  readonly name: string;
  readonly description?: string;
  /** Кто регистрирует: он руководитель, первый организатор и член с голосом. */
  readonly leaderId: string;
};

/** Действие организатора о человеке: кого касается и за что. */
export type MemberDecision = {
  readonly personId: string;
  readonly basis: string;
};

/** Приём: сразу с голосом или без него. */
export type AcceptMember = MemberDecision & { readonly voice: boolean };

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

/** Компания в списке. */
export type PolisSummary = {
  readonly polisId: string;
  readonly name: string;
  readonly since: Timestamp;
  readonly leaderId: string;
  readonly withVoice: number;
  readonly withoutVoice: number;
};

/** Действующее описание или путь к голосу: текст и с какого дня. */
export type PolisEdition = { readonly text: string; readonly since: Timestamp };

/** Компания сейчас: что действует и кто в ней. */
export type PolisDetails = {
  readonly polisId: string;
  readonly name: string;
  readonly description: PolisEdition | undefined;
  readonly since: Timestamp;
  readonly leaderId: string;
  readonly voicePath: PolisEdition | undefined;
  readonly members: readonly PolisMember[];
};

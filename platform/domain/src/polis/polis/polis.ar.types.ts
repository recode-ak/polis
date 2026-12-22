import type { Timestamp } from 'dmg-core';
import type { PolisRecordVo } from './polis.state';

/** Вход регистрации. */
export type CreatePolis = {
  readonly uuid: string;
  readonly name: string;
  readonly description?: string;
  /** Кто регистрирует: он руководитель и первый член с голосом. */
  readonly leaderId: string;
};

/** Действие руководителя о человеке: кого касается и за что. */
export type MemberDecision = {
  readonly personId: string;
  readonly basis: string;
};

/** Приём: сразу с голосом или без него. */
export type AcceptMember = MemberDecision & { readonly voice: boolean };

/** Член компании: с какого дня и есть ли голос. */
export type PolisMember = {
  readonly personId: string;
  readonly since: Timestamp;
  readonly voice: boolean;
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

/** Компания сейчас: что действует и кто в ней. */
export type PolisDetails = {
  readonly polisId: string;
  readonly name: string;
  readonly description: string | undefined;
  readonly since: Timestamp;
  readonly leaderId: string;
  readonly voicePath:
    | { readonly text: string; readonly since: Timestamp }
    | undefined;
  readonly members: readonly PolisMember[];
};

/** Что запись говорит: о ком она и какими словами. */
export type PolisRecordContent = {
  /** Нет — запись о компании, а не о человеке. */
  readonly personId?: string;
  /** Только у приёма: сразу ли с голосом. */
  readonly voice?: boolean;
  /** Текст автора; нет — вышел, не назвав причины. */
  readonly text?: string;
};

/** Запись истории для чтения. */
export type PolisHistoryRecord = PolisRecordContent & {
  readonly no: number;
  readonly kind: PolisRecordVo['kind'];
  readonly at: Timestamp;
  readonly by: string;
};

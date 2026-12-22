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

/** Запись истории для чтения: у любого вида — текст, который ввёл автор. */
export type PolisHistoryRecord = {
  readonly no: number;
  readonly kind: PolisRecordVo['kind'];
  readonly at: Timestamp;
  readonly by: string;
  readonly text: string;
};

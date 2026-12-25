import type { Timestamp } from 'dmg-core';
import type * as v from 'valibot';
import type { PolisFields, PolisRecordVo } from './polis.state';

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

/** Исправление основания: номер записи и новые слова. */
export type BasisCorrection = {
  readonly record: number;
  readonly basis: string;
};

/** Членство: с какого дня, есть ли голос и с какого дня он. */
export type PolisMembership = {
  readonly personId: string;
  readonly since: Timestamp;
  readonly voice: boolean;
  /** День последнего получения; нет — голоса нет. */
  readonly voiceSince: Timestamp | undefined;
};

/** Член компании и его место в группе организаторов. */
export type PolisMember = PolisMembership & {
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

/** Что запись говорит: о ком она и какими словами. */
export type PolisRecordContent = {
  /** Нет — запись о компании, а не о человеке. */
  readonly personId?: string;
  /** Только у смены руководителя: кто был до неё. */
  readonly previousLeaderId?: string;
  /** Только у приёма: сразу ли с голосом. */
  readonly voice?: boolean;
  /** Текст автора; нет — вышел, не назвав причины. */
  readonly text?: string;
  /** Прежние редакции основания, от старой к новой; нет — не исправляли. */
  readonly previous?: v.InferOutput<typeof PolisFields.previousBasis>;
};

/** Запись истории для чтения. */
export type PolisHistoryRecord = PolisRecordContent & {
  readonly no: number;
  readonly kind: PolisRecordVo['kind'];
  readonly at: Timestamp;
  readonly by: string;
};

import { ComparedName } from '@polis/kernel';
import {
  Aggregate,
  AggregateDef,
  type ErrorOf,
  type EventsOf,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import type {
  AcceptMember,
  BasisCorrection,
  CreatePolis,
  MemberDecision,
  PolisDetails,
  PolisEdition,
  PolisHistoryRecord,
  PolisRecordContent,
  PolisSummary,
} from './polis.ar.types';
import { PolisErrors } from './polis.errors';
import { PolisEvents } from './polis.events';
import { type PolisRecordVo, PolisState } from './polis.state';
import { PolisMembers } from './polis-members';
import { PolisOrganizers } from './polis-organizers';

export const PolisArDef = AggregateDef.define({
  name: 'polis',
  label: 'Компания',
  description:
    'Компания, её руководитель, организаторы и история. Имя, описание, путь к голосу, состав и организаторы следуют из записей; записи только добавляются, исправить можно лишь основание — прежнее остаётся рядом.',
  state: PolisState,
  events: PolisEvents,
  errors: PolisErrors,
});

type PolisEvent = EventsOf<typeof PolisArDef>;

type Unnumbered<R> = R extends unknown ? Omit<R, 'no' | 'at'> : never;

/** Запись без номера и дня: их ставит агрегат. */
type NewRecord = Unnumbered<PolisRecordVo>;

type WithBasis = Extract<PolisRecordVo, { basis?: string }>;

/** Основание записи и, если его исправляли, копия прежних редакций. */
function basisOf({ basis, previousBasis }: WithBasis): PolisRecordContent {
  const previous = previousBasis?.map((edition) => ({ ...edition }));
  return { text: basis, previous };
}

/** О ком запись и какими словами — у каждого вида своё. */
function contentOf(record: PolisRecordVo): PolisRecordContent {
  switch (record.kind) {
    case 'registered':
      return { personId: record.by, text: record.name };
    case 'described':
    case 'voicePath':
      return { text: record.text };
    case 'renamed':
      return { text: record.name };
    case 'left':
      return { personId: record.by, ...basisOf(record) };
    case 'accepted': {
      const { personId, voice } = record;
      return { personId, voice, ...basisOf(record) };
    }
    case 'leaderChanged': {
      const { personId, previousLeaderId } = record;
      return { personId, previousLeaderId, ...basisOf(record) };
    }
    default:
      return { personId: record.personId, ...basisOf(record) };
  }
}

export class PolisAr extends Aggregate<typeof PolisArDef> {
  private constructor(state: PolisState, events?: readonly PolisEvent[]) {
    super(PolisArDef, state, events);
  }

  static create(input: CreatePolis, at: Timestamp): Result<PolisAr, never> {
    const { uuid, name, description, leaderId } = input;
    const records: PolisState['records'] = [
      { kind: 'registered', no: 1, at, by: leaderId, name },
    ];
    if (description !== undefined) {
      records.push({
        kind: 'described',
        no: 2,
        at,
        by: leaderId,
        text: description,
      });
    }
    const state: PolisState = {
      ...PolisAr.newState(uuid, at),
      leaderId,
      records,
    };
    const registered = PolisEvents.registered.make({ polisId: uuid, leaderId });
    return ok(new PolisAr(state, [registered]));
  }

  static restore(snapshot: PolisState): PolisAr {
    return new PolisAr(snapshot);
  }

  /** Ведёт ли человек компанию; руководитель — организатор всегда. */
  isOrganizedBy(personId: string): boolean {
    return this.organizers().has(personId);
  }

  hasMember(personId: string): boolean {
    return this.members().has(personId);
  }

  /**
   * Называется ли компания так или называлась раньше: имя остаётся за ней.
   * Регистр и пробелы не в счёт.
   */
  hasHeldName(name: string): boolean {
    const wanted = new ComparedName(name);
    return this.state.records.some(
      (record) => 'name' in record && wanted.isSame(record.name),
    );
  }

  hasRecord(no: number): boolean {
    return this.state.records.some((record) => record.no === no);
  }

  isRecordedBy(no: number, personId: string): boolean {
    return this.state.records.some(
      (record) => record.no === no && record.by === personId,
    );
  }

  /** О смене ли руководителя запись: у её основания свой вид и предел. */
  isLeaderChange(no: number): boolean {
    return this.state.records.some(
      (record) => record.no === no && record.kind === 'leaderChanged',
    );
  }

  /** Новое имя — новой записью: прежнее остаётся в истории. */
  rename(
    name: string,
    by: string,
    at: Timestamp,
  ): Result<void, ErrorOf<typeof PolisErrors.NAME_SAME>> {
    if (this.name() === name) return PolisErrors.NAME_SAME.err();
    return this.append({ kind: 'renamed', by, name }, at);
  }

  /** Новое описание — новой записью: прежнее остаётся в истории. */
  describe(
    text: string,
    by: string,
    at: Timestamp,
  ): Result<void, ErrorOf<typeof PolisErrors.DESCRIPTION_SAME>> {
    if (this.description()?.text === text) {
      return PolisErrors.DESCRIPTION_SAME.err();
    }
    return this.append({ kind: 'described', by, text }, at);
  }

  /**
   * Новая редакция пути к голосу — новой записью: действует с `at`, прежняя
   * остаётся в истории. Тот же текст ничего не меняет — отказ.
   */
  setVoicePath(
    text: string,
    by: string,
    at: Timestamp,
  ): Result<void, ErrorOf<typeof PolisErrors.VOICE_PATH_SAME>> {
    if (this.voicePath()?.text === text) {
      return PolisErrors.VOICE_PATH_SAME.err();
    }
    return this.append({ kind: 'voicePath', by, text }, at);
  }

  /** Новый член со дня `at`; вернувшийся — тоже, прежние записи остаются. */
  accept(
    { personId, voice, basis }: AcceptMember,
    by: string,
    at: Timestamp,
  ): Result<void, ErrorOf<typeof PolisErrors.ALREADY_MEMBER>> {
    if (this.hasMember(personId)) return PolisErrors.ALREADY_MEMBER.err();
    return this.append(
      { kind: 'accepted', by, personId, voice, basis },
      at,
      PolisEvents.memberAccepted.make({ polisId: this.uuid, personId, voice }),
    );
  }

  grantVoice(
    { personId, basis }: MemberDecision,
    by: string,
    at: Timestamp,
  ): Result<
    void,
    ErrorOf<typeof PolisErrors.NOT_MEMBER | typeof PolisErrors.VOICE_ALREADY>
  > {
    const members = this.members();
    if (!members.has(personId)) return PolisErrors.NOT_MEMBER.err();
    if (members.hasVoice(personId)) return PolisErrors.VOICE_ALREADY.err();
    return this.append(
      { kind: 'voiceGranted', by, personId, basis },
      at,
      PolisEvents.voiceGranted.make({ polisId: this.uuid, personId }),
    );
  }

  /** Человек остаётся членом; у руководителя голос не снять. */
  revokeVoice(
    { personId, basis }: MemberDecision,
    by: string,
    at: Timestamp,
  ): Result<
    void,
    ErrorOf<
      | typeof PolisErrors.LEADER_PROTECTED
      | typeof PolisErrors.NOT_MEMBER
      | typeof PolisErrors.VOICE_ABSENT
    >
  > {
    const members = this.members();
    if (this.isLedBy(personId)) return PolisErrors.LEADER_PROTECTED.err();
    if (!members.has(personId)) return PolisErrors.NOT_MEMBER.err();
    if (!members.hasVoice(personId)) return PolisErrors.VOICE_ABSENT.err();
    return this.append(
      { kind: 'voiceRevoked', by, personId, basis },
      at,
      PolisEvents.voiceRevoked.make({ polisId: this.uuid, personId }),
    );
  }

  exclude(
    { personId, basis }: MemberDecision,
    by: string,
    at: Timestamp,
  ): Result<
    void,
    ErrorOf<typeof PolisErrors.LEADER_PROTECTED | typeof PolisErrors.NOT_MEMBER>
  > {
    if (this.isLedBy(personId)) return PolisErrors.LEADER_PROTECTED.err();
    if (!this.hasMember(personId)) return PolisErrors.NOT_MEMBER.err();
    return this.append(
      { kind: 'excluded', by, personId, basis },
      at,
      PolisEvents.memberExcluded.make({ polisId: this.uuid, personId }),
    );
  }

  /** Организатором берут члена компании, и без голоса. */
  addOrganizer(
    { personId, basis }: MemberDecision,
    by: string,
    at: Timestamp,
  ): Result<
    void,
    ErrorOf<
      typeof PolisErrors.NOT_MEMBER | typeof PolisErrors.ORGANIZER_ALREADY
    >
  > {
    if (!this.hasMember(personId)) return PolisErrors.NOT_MEMBER.err();
    if (this.isOrganizedBy(personId)) {
      return PolisErrors.ORGANIZER_ALREADY.err();
    }
    return this.append(
      { kind: 'organizerAdded', by, personId, basis },
      at,
      PolisEvents.organizerAdded.make({ polisId: this.uuid, personId }),
    );
  }

  /** Членом и с голосом человек остаётся; руководителя не вывести. */
  removeOrganizer(
    { personId, basis }: MemberDecision,
    by: string,
    at: Timestamp,
  ): Result<
    void,
    ErrorOf<
      typeof PolisErrors.LEADER_PROTECTED | typeof PolisErrors.ORGANIZER_ABSENT
    >
  > {
    if (this.isLedBy(personId)) return PolisErrors.LEADER_PROTECTED.err();
    if (!this.isOrganizedBy(personId)) {
      return PolisErrors.ORGANIZER_ABSENT.err();
    }
    return this.append(
      { kind: 'organizerRemoved', by, personId, basis },
      at,
      PolisEvents.organizerRemoved.make({ polisId: this.uuid, personId }),
    );
  }

  /**
   * Руководит с `at` другой организатор с голосом; прежний остаётся в группе.
   * Запись и `leaderId` меняются одной мутацией: порознь они разошлись бы.
   */
  changeLeader(
    { personId, basis }: MemberDecision,
    by: string,
    at: Timestamp,
  ): Result<
    void,
    ErrorOf<
      | typeof PolisErrors.LEADER_SAME
      | typeof PolisErrors.ORGANIZER_ABSENT
      | typeof PolisErrors.LEADER_NEEDS_VOICE
    >
  > {
    if (this.isLedBy(personId)) return PolisErrors.LEADER_SAME.err();
    if (!this.isOrganizedBy(personId)) {
      return PolisErrors.ORGANIZER_ABSENT.err();
    }
    if (!this.members().hasVoice(personId)) {
      return PolisErrors.LEADER_NEEDS_VOICE.err();
    }
    return this.change(at, (draft, emit) => {
      const { leaderId: previousLeaderId, records } = draft;
      const no = records.length + 1;
      const about = { personId, previousLeaderId, basis };
      records.push({ kind: 'leaderChanged', no, at, by, ...about });
      draft.leaderId = personId;
      emit(
        PolisEvents.leaderChanged.make({
          polisId: this.uuid,
          leaderId: personId,
          previousLeaderId,
        }),
      );
      return ok();
    });
  }

  /** Выходит автор записи; что он член, решает право `canLeave`. */
  leave(
    basis: string | undefined,
    by: string,
    at: Timestamp,
  ): Result<void, ErrorOf<typeof PolisErrors.LEADER_CANNOT_LEAVE>> {
    if (this.isLedBy(by)) return PolisErrors.LEADER_CANNOT_LEAVE.err();
    return this.append(
      { kind: 'left', by, basis },
      at,
      PolisEvents.memberLeft.make({ polisId: this.uuid, personId: by }),
    );
  }

  /**
   * Новые слова в той же записи; прежние остаются рядом с днём исправления.
   * Что исправляет автор, решает право `canCorrect`.
   */
  correctBasis(
    { record: no, basis }: BasisCorrection,
    at: Timestamp,
  ): Result<
    void,
    ErrorOf<
      | typeof PolisErrors.RECORD_NOT_FOUND
      | typeof PolisErrors.BASIS_ABSENT
      | typeof PolisErrors.BASIS_SAME
    >
  > {
    return this.change(at, (draft) => {
      const record = draft.records.find((r) => r.no === no);
      if (!record) return PolisErrors.RECORD_NOT_FOUND.err({ record: no });
      if (!('basis' in record) || record.basis === undefined) {
        return PolisErrors.BASIS_ABSENT.err();
      }
      const { basis: text, previousBasis = [] } = record;
      if (text === basis) return PolisErrors.BASIS_SAME.err();
      record.previousBasis = [...previousBasis, { text, correctedAt: at }];
      record.basis = basis;
      return ok();
    });
  }

  summary(): PolisSummary {
    const members = this.members().list();
    const withVoice = members.filter((member) => member.voice).length;
    return {
      ...this.heading(),
      withVoice,
      withoutVoice: members.length - withVoice,
    };
  }

  details(): PolisDetails {
    const organizers = this.organizers();
    return {
      ...this.heading(),
      description: this.description(),
      voicePath: this.voicePath(),
      members: this.members()
        .list()
        .map((member) => ({
          ...member,
          organizerSince: organizers.since(member.personId),
        })),
    };
  }

  /**
   * Записи по порядку; назван человек — только о нём, с прежними номерами.
   * Смена руководителя — и о новом, и о прежнем.
   */
  history(personId?: string): readonly PolisHistoryRecord[] {
    const all = this.state.records.map((record) => {
      const { no, kind, at, by } = record;
      return { no, kind, at, by, ...contentOf(record) };
    });
    return personId === undefined
      ? all
      : all.filter((record) =>
          [record.personId, record.previousLeaderId].includes(personId),
        );
  }

  /** Все, кого называют компания и её история; повторы возможны. */
  peopleIds(): readonly string[] {
    return this.history()
      .flatMap(({ by, personId, previousLeaderId }) => [
        by,
        personId,
        previousLeaderId,
      ])
      .filter((id) => id !== undefined);
  }

  /** Новая запись — следующим номером; `event` — если её ждут другие. */
  private append(
    record: NewRecord,
    at: Timestamp,
    event?: PolisEvent,
  ): Result<void, never> {
    return this.change(at, (draft, emit) => {
      draft.records.push({ ...record, no: draft.records.length + 1, at });
      if (event) emit(event);
      return ok();
    });
  }

  private isLedBy(personId: string): boolean {
    return this.state.leaderId === personId;
  }

  private heading() {
    return {
      polisId: this.uuid,
      name: this.name(),
      since: this.state.records[0].at,
      leaderId: this.state.leaderId,
    };
  }

  private name(): string {
    const { records } = this.state;
    return (records.findLast((r) => r.kind === 'renamed') ?? records[0]).name;
  }

  private description(): PolisEdition | undefined {
    const last = this.state.records.findLast((r) => r.kind === 'described');
    return last && { text: last.text, since: last.at };
  }

  private voicePath(): PolisEdition | undefined {
    const last = this.state.records.findLast((r) => r.kind === 'voicePath');
    return last && { text: last.text, since: last.at };
  }

  private members(): PolisMembers {
    return new PolisMembers(this.state.records);
  }

  private organizers(): PolisOrganizers {
    return new PolisOrganizers(this.state.records);
  }
}

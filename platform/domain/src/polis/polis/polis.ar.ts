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
  CreatePolis,
  MemberDecision,
  PolisDetails,
  PolisHistoryRecord,
  PolisRecordContent,
  PolisSummary,
} from './polis.ar.types';
import { PolisErrors } from './polis.errors';
import { PolisEvents } from './polis.events';
import { type PolisRecordVo, PolisState } from './polis.state';
import { PolisMembers } from './polis-members';
import { PolisName } from './polis-name';

export const PolisArDef = AggregateDef.define({
  name: 'polis',
  label: 'Компания',
  description:
    'Компания, её руководитель и история. Имя, путь к голосу и состав следуют из записей; записи только добавляются.',
  state: PolisState,
  events: PolisEvents,
  errors: PolisErrors,
});

type PolisEvent = EventsOf<typeof PolisArDef>;

type Unnumbered<R> = R extends unknown ? Omit<R, 'no' | 'at'> : never;

/** Запись без номера и дня: их ставит агрегат. */
type NewRecord = Unnumbered<PolisRecordVo>;

/** О ком запись и какими словами — у каждого вида своё. */
function contentOf(record: PolisRecordVo): PolisRecordContent {
  switch (record.kind) {
    case 'registered':
      return { personId: record.by, text: record.name };
    case 'voicePath':
      return { text: record.text };
    case 'left':
      return { personId: record.by, text: record.basis };
    case 'accepted': {
      const { personId, voice, basis } = record;
      return { personId, voice, text: basis };
    }
    default:
      return { personId: record.personId, text: record.basis };
  }
}

export class PolisAr extends Aggregate<typeof PolisArDef> {
  private constructor(state: PolisState, events?: readonly PolisEvent[]) {
    super(PolisArDef, state, events);
  }

  static create(input: CreatePolis, at: Timestamp): Result<PolisAr, never> {
    const { uuid, name, description, leaderId } = input;
    const state: PolisState = {
      ...PolisAr.newState(uuid, at),
      description,
      leaderId,
      records: [{ kind: 'registered', no: 1, at, by: leaderId, name }],
    };
    const registered = PolisEvents.registered.make({ polisId: uuid, leaderId });
    return ok(new PolisAr(state, [registered]));
  }

  static restore(snapshot: PolisState): PolisAr {
    return new PolisAr(snapshot);
  }

  isLedBy(personId: string): boolean {
    return this.state.leaderId === personId;
  }

  hasMember(personId: string): boolean {
    return this.members().has(personId);
  }

  /** Так ли компания называется сейчас; регистр и пробелы не в счёт. */
  isNamed(name: string): boolean {
    return new PolisName(this.name()).isSame(name);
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
    return this.change(at, (draft) => {
      const no = draft.records.length + 1;
      draft.records.push({ kind: 'voicePath', no, at, by, text });
      return ok();
    });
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
      PolisEvents.memberAccepted.make({ polisId: this.uuid, personId, voice }),
      at,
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
      PolisEvents.voiceGranted.make({ polisId: this.uuid, personId }),
      at,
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
      PolisEvents.voiceRevoked.make({ polisId: this.uuid, personId }),
      at,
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
      PolisEvents.memberExcluded.make({ polisId: this.uuid, personId }),
      at,
    );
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
      PolisEvents.memberLeft.make({ polisId: this.uuid, personId: by }),
      at,
    );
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
    return {
      ...this.heading(),
      description: this.state.description,
      voicePath: this.voicePath(),
      members: this.members().list(),
    };
  }

  /** Записи по порядку; назван человек — только о нём, с прежними номерами. */
  history(personId?: string): readonly PolisHistoryRecord[] {
    const all = this.state.records.map((record) => {
      const { no, kind, at, by } = record;
      return { no, kind, at, by, ...contentOf(record) };
    });
    return personId === undefined
      ? all
      : all.filter((record) => record.personId === personId);
  }

  /** Все, кого называют компания и её история; повторы возможны. */
  peopleIds(): readonly string[] {
    return this.history().flatMap(({ by, personId }) =>
      personId === undefined ? [by] : [by, personId],
    );
  }

  /** Запись о человеке — следующим номером, вместе со своим событием. */
  private append(
    record: NewRecord,
    event: PolisEvent,
    at: Timestamp,
  ): Result<void, never> {
    return this.change(at, (draft, emit) => {
      draft.records.push({ ...record, no: draft.records.length + 1, at });
      emit(event);
      return ok();
    });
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
    return this.state.records[0].name;
  }

  private voicePath(): PolisDetails['voicePath'] {
    const last = this.state.records.findLast((r) => r.kind === 'voicePath');
    return last && { text: last.text, since: last.at };
  }

  private members(): PolisMembers {
    return new PolisMembers(this.state.records);
  }
}

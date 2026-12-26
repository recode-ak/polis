import { ComparedName, nextRecord } from '@polis/kernel';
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
  OwnerAppDecision,
  PolisDetails,
  PolisMember,
  PolisSummary,
} from './polis.ar.types';
import { PolisErrors } from './polis.errors';
import { PolisEvents } from './polis.events';
import { type PolisKind, PolisState } from './polis.state';

export const PolisArDef = AggregateDef.define({
  name: 'polis',
  label: 'Полис',
  description:
    'Компания, проект-полис или подразделение как сейчас: вид, внутри кого стоит, имя и прежние имена, описание, путь к голосу, приложение-хозяин, руководитель, члены, их голос и место среди организаторов. Каждая перемена — ещё и событие: из них — история.',
  state: PolisState,
  events: PolisEvents,
  errors: PolisErrors,
});

type PolisEvent = EventsOf<typeof PolisArDef>;

const memberOf = ({ members }: Pick<PolisState, 'members'>, personId: string) =>
  members.find((member) => member.personId === personId);

/** В составе и в группе организаторов человека больше нет. */
function part(draft: Pick<PolisState, 'members'>, personId: string): void {
  draft.members = draft.members.filter(
    (member) => member.personId !== personId,
  );
}

export class PolisAr extends Aggregate<typeof PolisArDef> {
  private constructor(state: PolisState, events?: readonly PolisEvent[]) {
    super(PolisArDef, state, events);
  }

  /** Автор записей — кто завёл; себя не назвал — членом не станет. */
  static create(
    input: CreatePolis,
    by: string,
    at: Timestamp,
  ): Result<PolisAr, never> {
    const { uuid, name, description, leaderId, basis, place, ownerApp } = input;
    const group = new Set([leaderId, ...(input.organizerIds ?? [])]);
    const days = { since: at, voiceSince: at, organizerSince: at };
    const state: PolisState = {
      ...PolisAr.newState(uuid, at),
      ...(place && { kind: place.kind, parentId: place.parent.polisId }),
      name,
      ...(ownerApp !== undefined && { ownerApp }),
      formerNames: [],
      leaderId,
      members: [...group].map((personId) => ({ personId, ...days })),
      lastRecord: 0,
    };
    const registered = {
      ...{ ...nextRecord(state, by, at), name, personId: leaderId, basis },
      ...(place && { polisKind: place.kind, parent: place.parent }),
      ...(ownerApp !== undefined && { ownerApp }),
    };
    const events: PolisEvent[] = [PolisEvents.registered.make(registered)];
    if (description !== undefined) {
      state.description = { text: description, since: at };
      const described = nextRecord(state, by, at);
      const was = { description: null };
      events.push(
        PolisEvents.described.make({ ...described, description, was }),
      );
    }
    group.delete(leaderId);
    for (const personId of group) {
      const about = { personId, basis };
      const accepted = { ...nextRecord(state, by, at), ...about, voice: true };
      const added = { ...nextRecord(state, by, at), ...about };
      events.push(PolisEvents.accepted.make(accepted));
      events.push(PolisEvents.organizerAdded.make(added));
    }
    return ok(new PolisAr(state, events));
  }

  static restore(snapshot: PolisState): PolisAr {
    return new PolisAr(snapshot);
  }

  /** Прежняя запись вида не называет: она — компания. */
  get kind(): PolisKind {
    return this.state.kind ?? 'company';
  }

  /** Внутри кого стоит; нет — стоит сам. */
  get parentId(): string | undefined {
    return this.state.parentId;
  }

  /** Ведёт ли человек компанию; руководитель — организатор всегда. */
  isOrganizedBy(personId: string): boolean {
    return memberOf(this.state, personId)?.organizerSince !== undefined;
  }

  hasMember(personId: string): boolean {
    return memberOf(this.state, personId) !== undefined;
  }

  /**
   * Называется ли компания так или называлась раньше: имя остаётся за ней.
   * Регистр и пробелы не в счёт.
   */
  hasHeldName(name: string): boolean {
    const wanted = new ComparedName(name);
    const { formerNames, name: current } = this.state;
    return [current, ...formerNames].some((held) => wanted.isSame(held));
  }

  /** Новое имя; прежнее остаётся за компанией. */
  rename(
    name: string,
    by: string,
    at: Timestamp,
  ): Result<void, ErrorOf<typeof PolisErrors.NAME_SAME>> {
    return this.change(at, (draft, emit) => {
      const was = { name: draft.name };
      if (was.name === name) return PolisErrors.NAME_SAME.err();
      draft.formerNames.push(was.name);
      draft.name = name;
      const said = nextRecord(draft, by, at);
      emit(PolisEvents.renamed.make({ ...said, name, was }));
      return ok();
    });
  }

  /** Новое описание — целиком. */
  describe(
    text: string,
    by: string,
    at: Timestamp,
  ): Result<void, ErrorOf<typeof PolisErrors.DESCRIPTION_SAME>> {
    return this.change(at, (draft, emit) => {
      const was = { description: draft.description?.text ?? null };
      if (was.description === text) return PolisErrors.DESCRIPTION_SAME.err();
      draft.description = { text, since: at };
      const said = nextRecord(draft, by, at);
      emit(PolisEvents.described.make({ ...said, description: text, was }));
      return ok();
    });
  }

  /** Новая редакция пути к голосу — целиком: действует с `at`. */
  setVoicePath(
    text: string,
    by: string,
    at: Timestamp,
  ): Result<void, ErrorOf<typeof PolisErrors.VOICE_PATH_SAME>> {
    return this.change(at, (draft, emit) => {
      const was = { voicePath: draft.voicePath?.text ?? null };
      if (was.voicePath === text) return PolisErrors.VOICE_PATH_SAME.err();
      draft.voicePath = { text, since: at };
      const said = nextRecord(draft, by, at);
      emit(PolisEvents.voicePath.make({ ...said, voicePath: text, was }));
      return ok();
    });
  }

  /** Приложение, которое ведёт полис: назвать или сменить; прав оно не даёт. */
  setOwnerApp(
    { ownerApp, basis }: OwnerAppDecision,
    by: string,
    at: Timestamp,
  ): Result<void, ErrorOf<typeof PolisErrors.OWNER_APP_SAME>> {
    return this.change(at, (draft, emit) => {
      const was = { ownerApp: draft.ownerApp ?? null };
      if (was.ownerApp === ownerApp) return PolisErrors.OWNER_APP_SAME.err();
      draft.ownerApp = ownerApp;
      const said = nextRecord(draft, by, at);
      emit(PolisEvents.ownerAppSet.make({ ...said, ownerApp, basis, was }));
      return ok();
    });
  }

  /** Новый член со дня `at`; вернувшийся — тоже, и встаёт в конец. */
  accept(
    { personId, voice, basis }: AcceptMember,
    by: string,
    at: Timestamp,
  ): Result<void, ErrorOf<typeof PolisErrors.ALREADY_MEMBER>> {
    return this.change(at, (draft, emit) => {
      if (memberOf(draft, personId)) return PolisErrors.ALREADY_MEMBER.err();
      const voiceSince = voice ? at : undefined;
      draft.members.push({ personId, since: at, voiceSince });
      const said = nextRecord(draft, by, at);
      emit(PolisEvents.accepted.make({ ...said, personId, voice, basis }));
      return ok();
    });
  }

  grantVoice(
    { personId, basis }: MemberDecision,
    by: string,
    at: Timestamp,
  ): Result<
    void,
    ErrorOf<typeof PolisErrors.NOT_MEMBER | typeof PolisErrors.VOICE_ALREADY>
  > {
    return this.change(at, (draft, emit) => {
      const member = memberOf(draft, personId);
      if (!member) return PolisErrors.NOT_MEMBER.err();
      if (member.voiceSince !== undefined) {
        return PolisErrors.VOICE_ALREADY.err();
      }
      member.voiceSince = at;
      const said = nextRecord(draft, by, at);
      emit(PolisEvents.voiceGranted.make({ ...said, personId, basis }));
      return ok();
    });
  }

  /** Человек остаётся членом; у организатора голос не снять. */
  revokeVoice(
    { personId, basis }: MemberDecision,
    by: string,
    at: Timestamp,
  ): Result<
    void,
    ErrorOf<
      | typeof PolisErrors.LEADER_PROTECTED
      | typeof PolisErrors.NOT_MEMBER
      | typeof PolisErrors.ORGANIZER_NEEDS_VOICE
      | typeof PolisErrors.VOICE_ABSENT
    >
  > {
    if (this.isLedBy(personId)) return PolisErrors.LEADER_PROTECTED.err();
    return this.change(at, (draft, emit) => {
      const member = memberOf(draft, personId);
      if (!member) return PolisErrors.NOT_MEMBER.err();
      if (member.organizerSince !== undefined) {
        return PolisErrors.ORGANIZER_NEEDS_VOICE.err();
      }
      if (member.voiceSince === undefined) {
        return PolisErrors.VOICE_ABSENT.err();
      }
      member.voiceSince = undefined;
      const said = nextRecord(draft, by, at);
      emit(PolisEvents.voiceRevoked.make({ ...said, personId, basis }));
      return ok();
    });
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
    return this.change(at, (draft, emit) => {
      part(draft, personId);
      const said = nextRecord(draft, by, at);
      emit(PolisEvents.excluded.make({ ...said, personId, basis }));
      return ok();
    });
  }

  /** Организатором берут члена компании с голосом. */
  addOrganizer(
    { personId, basis }: MemberDecision,
    by: string,
    at: Timestamp,
  ): Result<
    void,
    ErrorOf<
      | typeof PolisErrors.NOT_MEMBER
      | typeof PolisErrors.ORGANIZER_ALREADY
      | typeof PolisErrors.ORGANIZER_NEEDS_VOICE
    >
  > {
    return this.change(at, (draft, emit) => {
      const member = memberOf(draft, personId);
      if (!member) return PolisErrors.NOT_MEMBER.err();
      if (member.organizerSince !== undefined) {
        return PolisErrors.ORGANIZER_ALREADY.err();
      }
      if (member.voiceSince === undefined) {
        return PolisErrors.ORGANIZER_NEEDS_VOICE.err();
      }
      member.organizerSince = at;
      const said = nextRecord(draft, by, at);
      emit(PolisEvents.organizerAdded.make({ ...said, personId, basis }));
      return ok();
    });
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
    return this.change(at, (draft, emit) => {
      const member = memberOf(draft, personId);
      if (member?.organizerSince === undefined) {
        return PolisErrors.ORGANIZER_ABSENT.err();
      }
      member.organizerSince = undefined;
      const said = nextRecord(draft, by, at);
      emit(PolisEvents.organizerRemoved.make({ ...said, personId, basis }));
      return ok();
    });
  }

  /** Руководит с `at` другой организатор; прежний — в группе. */
  changeLeader(
    { personId, basis }: MemberDecision,
    by: string,
    at: Timestamp,
  ): Result<
    void,
    ErrorOf<
      typeof PolisErrors.LEADER_SAME | typeof PolisErrors.ORGANIZER_ABSENT
    >
  > {
    if (this.isLedBy(personId)) return PolisErrors.LEADER_SAME.err();
    return this.change(at, (draft, emit) => {
      const member = memberOf(draft, personId);
      if (member?.organizerSince === undefined) {
        return PolisErrors.ORGANIZER_ABSENT.err();
      }
      const { leaderId: previousLeaderId } = draft;
      draft.leaderId = personId;
      const about = { personId, previousLeaderId, basis };
      const said = nextRecord(draft, by, at);
      emit(PolisEvents.leaderChanged.make({ ...said, ...about }));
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
    return this.change(at, (draft, emit) => {
      part(draft, by);
      const said = nextRecord(draft, by, at);
      emit(PolisEvents.left.make({ ...said, personId: by, basis }));
      return ok();
    });
  }

  /**
   * Новые слова основания — своей записью: в самой компании их нет, что было,
   * называет вызывающий по событиям. Что исправляет автор, решает право
   * `canCorrect`.
   */
  correctBasis(
    { record, was, basis }: BasisCorrection,
    by: string,
    at: Timestamp,
  ): Result<
    void,
    ErrorOf<typeof PolisErrors.BASIS_ABSENT | typeof PolisErrors.BASIS_SAME>
  > {
    if (was === undefined) return PolisErrors.BASIS_ABSENT.err();
    if (was === basis) return PolisErrors.BASIS_SAME.err();
    const words = { record, field: 'basis', text: basis } as const;
    return this.change(at, (draft, emit) => {
      const said = { ...nextRecord(draft, by, at), ...words };
      emit(PolisEvents.wordsCorrected.make({ ...said, was: { text: was } }));
      return ok();
    });
  }

  summary(): PolisSummary {
    const members = this.members();
    const withVoice = members.filter((member) => member.voice).length;
    return {
      ...this.heading(),
      withVoice,
      withoutVoice: members.length - withVoice,
    };
  }

  details(): PolisDetails {
    const { description, voicePath } = this.state;
    return {
      ...this.heading(),
      description,
      voicePath,
      members: this.members(),
    };
  }

  private isLedBy(personId: string): boolean {
    return this.state.leaderId === personId;
  }

  private heading() {
    const { uuid: polisId, createdAt: since, ...now } = this.state;
    const { name, leaderId, ownerApp } = now;
    const { kind, parentId } = this;
    return { polisId, name, kind, parentId, ownerApp, since, leaderId };
  }

  private members(): PolisMember[] {
    return this.state.members.map(({ personId, since, ...from }) => {
      const { voiceSince, organizerSince } = from;
      const voice = voiceSince !== undefined;
      return { personId, since, voice, voiceSince, organizerSince };
    });
  }
}

import {
  type Author,
  authorFields,
  ComparedName,
  dayOf,
  type Happened,
  nextRecord,
} from '@polis/kernel';
import {
  Aggregate,
  AggregateDef,
  type DomainError,
  type Err,
  type ErrorOf,
  type EventsOf,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import type {
  AcceptMember,
  AddParticipant,
  BasisCorrection,
  CreatePolis,
  EndParticipation,
  EnterPolis,
  KindDecision,
  LeaveParticipation,
  MemberDecision,
  MovedPerson,
  OutcomeDecision,
  OwnerAppDecision,
  PolisDetails,
  PolisMember,
  PolisParticipant,
  PolisSummary,
  TakePeople,
} from './polis.ar.types';
import { PolisErrors } from './polis.errors';
import { PolisEvents } from './polis.events';
import { KINDS_INSIDE, type PolisKind, PolisState } from './polis.state';

export const PolisArDef = AggregateDef.define({
  name: 'polis',
  label: 'Полис',
  description:
    'Компания, проект-полис или подразделение как сейчас: вид, внутри кого стоит, имя и прежние имена, описание, путь к голосу, приложение-хозяин, руководитель, члены, их голос и место среди организаторов; участники с периодами и итогом, открыт ли набор, закрыт ли сам. Каждая перемена — ещё и событие: из них — история.',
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

/** Что о перемене сказали: почему и когда она случилась. */
type Said = { readonly basis?: string; readonly happened?: Happened };

type Participants = Pick<PolisState, 'participants'>;
type Participant = NonNullable<PolisState['participants']>[number];
type Period = Participant['periods'][number];

const participantOf = (
  { participants = [] }: Readonly<Participants>,
  personId: string,
) => participants.find((participant) => participant.personId === personId);

/** Участник — каким его показывают: без номеров записей. */
const participationOf = ({
  personId,
  periods,
  outcome,
}: Participant): PolisParticipant => ({
  personId,
  periods: periods.map(({ periodId, came, gone }) => ({
    periodId,
    came: shown(came),
    ...(gone && { gone: shown(gone) }),
  })),
  ...(outcome && { outcome }),
});

/** Период, который ещё идёт; нет — человек сейчас не участник. */
const openPeriodOf = (state: Readonly<Participants>, personId: string) =>
  participantOf(state, personId)?.periods.find(({ gone }) => !gone);

/** Период, который заканчивают: названный или, без id, открытый. */
function periodToEnd(
  state: Readonly<Participants>,
  personId: string,
  periodId: string | undefined,
): Result<
  Period,
  ErrorOf<
    | typeof PolisErrors.NOT_PARTICIPANT
    | typeof PolisErrors.PERIOD_ENDED
    | typeof PolisErrors.PERIOD_NOT_FOUND
  >
> {
  if (periodId === undefined) {
    const open = openPeriodOf(state, personId);
    return open ? ok(open) : PolisErrors.NOT_PARTICIPANT.err();
  }
  const named = participantOf(state, personId)?.periods.find(
    (period) => period.periodId === periodId,
  );
  if (!named) return PolisErrors.PERIOD_NOT_FOUND.err({ periodId });
  return named.gone ? PolisErrors.PERIOD_ENDED.err({ periodId }) : ok(named);
}

/** Номер записи — своё дело полиса: по нему меняют причину. */
const shown = ({
  at,
  how,
  basis,
  happened,
}: Period['came'] | NonNullable<Period['gone']>) => ({
  at,
  how,
  ...(basis !== undefined && { basis }),
  ...(happened && { happened }),
});

/** Человек принят: участником он больше не остаётся, записи об уходе нет. */
function endByAcceptance(
  draft: Participants,
  personId: string,
  { at, basis, record }: Omit<NonNullable<Period['gone']>, 'how'>,
): void {
  const period = openPeriodOf(draft, personId);
  if (period) period.gone = { at, how: 'accepted', basis, record };
}

/** Новый период: первый — вместе с участником, дальше — в конец. */
function begin(draft: Participants, personId: string, period: Period): void {
  const known = participantOf(draft, personId);
  if (known) known.periods.push(period);
  else {
    draft.participants = [
      ...(draft.participants ?? []),
      { personId, periods: [period] },
    ];
  }
}

/**
 * Слова приложения без человека — единственное объяснение: причина нужна.
 * Перенесённому — нет: почему так было, могли и не записать.
 */
const explained = (by: Author, { basis, happened }: Said) =>
  typeof by !== 'string' && basis === undefined && !happened?.imported
    ? PolisErrors.BASIS_REQUIRED.err()
    : ok();

/**
 * Не пересёкся ли период по дням с прошлым или с самим собой. Сверяют только
 * названный день: живую перемену чужой неверный день не остановит.
 */
function follows(
  happened: Happened | undefined,
  previous: (Said & { readonly at: Timestamp }) | undefined,
): Result<void, ErrorOf<typeof PolisErrors.PERIOD_DAY_EARLY>> {
  if (happened === undefined || previous === undefined) return ok();
  const notBefore = dayOf(previous);
  return happened.day < notBefore
    ? PolisErrors.PERIOD_DAY_EARLY.err({ notBefore })
    : ok();
}

/** Чем кончился последний период человека; нет — не было или ещё идёт. */
const lastEndOf = (state: Readonly<Participants>, personId: string) =>
  participantOf(state, personId)?.periods.at(-1)?.gone;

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
    const { uuid, name, description, leaderId, basis, place } = input;
    const { ownerApp, happened } = input;
    const own = {
      ...(ownerApp !== undefined && { ownerApp }),
      happened,
    };
    const group = new Set([leaderId, ...(input.organizerIds ?? [])]);
    const days = { since: at, voiceSince: at, organizerSince: at };
    const state: PolisState = {
      ...PolisAr.newState(uuid, at),
      ...(place && { kind: place.kind, parentId: place.parent.polisId }),
      name,
      ...own,
      formerNames: [],
      leaderId,
      members: [...group].map((personId) => ({ personId, ...days })),
      lastRecord: 0,
    };
    const registered = {
      ...{ ...nextRecord(state, by, at), name, personId: leaderId, basis },
      ...(place && { polisKind: place.kind, parent: place.parent }),
      ...own,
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

  /** Бывает ли внутри полис такого вида. */
  takesInside(kind: PolisKind): boolean {
    return KINDS_INSIDE[this.kind].includes(kind);
  }

  /** Внутри кого стоит; нет — стоит сам. */
  get parentId(): string | undefined {
    return this.state.parentId;
  }

  /** Приложение, которое ведёт полис; нет — не названо. */
  get ownerApp(): string | undefined {
    return this.state.ownerApp;
  }

  /** Закрыт вслед за своим проектом; открыть его нельзя. */
  get isClosed(): boolean {
    return this.state.closed !== undefined;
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
  ): Result<
    void,
    ErrorOf<typeof PolisErrors.CLOSED | typeof PolisErrors.NAME_SAME>
  > {
    return this.changeOpen(at, (draft, emit) => {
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
  ): Result<
    void,
    ErrorOf<typeof PolisErrors.CLOSED | typeof PolisErrors.DESCRIPTION_SAME>
  > {
    return this.changeOpen(at, (draft, emit) => {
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
  ): Result<
    void,
    ErrorOf<typeof PolisErrors.CLOSED | typeof PolisErrors.VOICE_PATH_SAME>
  > {
    return this.changeOpen(at, (draft, emit) => {
      const was = { voicePath: draft.voicePath?.text ?? null };
      if (was.voicePath === text) return PolisErrors.VOICE_PATH_SAME.err();
      draft.voicePath = { text, since: at };
      const said = nextRecord(draft, by, at);
      emit(PolisEvents.voicePath.make({ ...said, voicePath: text, was }));
      return ok();
    });
  }

  /** Приложение, которое ведёт полис: назвать или сменить; меняют полис из него. */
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

  /**
   * Новый вид: проект — подразделением или компанией, подразделение — проектом
   * или компанией. Новому виду должны подходить и место, и то, что стоит прямо
   * внутри, — закрытое тоже: оно остаётся там навсегда.
   */
  changeKind(
    { kind, basis, parent, inside }: KindDecision,
    by: string,
    at: Timestamp,
  ): Result<
    void,
    ErrorOf<
      | typeof PolisErrors.CLOSED
      | typeof PolisErrors.KIND_SAME
      | typeof PolisErrors.KIND_FINAL
      | typeof PolisErrors.PLACE_FORBIDDEN
      | typeof PolisErrors.INSIDE_FORBIDDEN
    >
  > {
    return this.changeOpen(at, (draft, emit) => {
      const was = { polisKind: this.kind };
      if (was.polisKind === kind) return PolisErrors.KIND_SAME.err();
      if (was.polisKind === 'company') return PolisErrors.KIND_FINAL.err();
      if (!parent.takesInside(kind)) return PolisErrors.PLACE_FORBIDDEN.err();
      const polises = inside
        .filter((one) => !KINDS_INSIDE[kind].includes(one.kind))
        .map(({ polisId, name }) => ({ polisId, name }));
      if (polises.length > 0) {
        return PolisErrors.INSIDE_FORBIDDEN.err({ polises });
      }
      draft.kind = kind;
      const said = nextRecord(draft, by, at);
      emit(
        PolisEvents.kindChanged.make({ ...said, polisKind: kind, basis, was }),
      );
      return ok();
    });
  }

  /** Новый член со дня `at`; вернувшийся — тоже, и встаёт в конец; был участником — период закончен. */
  accept(
    { personId, voice, basis }: AcceptMember,
    by: string,
    at: Timestamp,
  ): Result<
    void,
    ErrorOf<typeof PolisErrors.CLOSED | typeof PolisErrors.ALREADY_MEMBER>
  > {
    return this.changeOpen(at, (draft, emit) => {
      if (memberOf(draft, personId)) return PolisErrors.ALREADY_MEMBER.err();
      const voiceSince = voice ? at : undefined;
      draft.members.push({ personId, since: at, voiceSince });
      const said = nextRecord(draft, by, at);
      endByAcceptance(draft, personId, { at, basis, record: said.no });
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
    ErrorOf<
      | typeof PolisErrors.CLOSED
      | typeof PolisErrors.NOT_MEMBER
      | typeof PolisErrors.VOICE_ALREADY
    >
  > {
    return this.changeOpen(at, (draft, emit) => {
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
      | typeof PolisErrors.CLOSED
      | typeof PolisErrors.LEADER_PROTECTED
      | typeof PolisErrors.NOT_MEMBER
      | typeof PolisErrors.ORGANIZER_NEEDS_VOICE
      | typeof PolisErrors.VOICE_ABSENT
    >
  > {
    return this.changeOpen(at, (draft, emit) => {
      if (this.isLedBy(personId)) return PolisErrors.LEADER_PROTECTED.err();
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
    ErrorOf<
      | typeof PolisErrors.CLOSED
      | typeof PolisErrors.LEADER_PROTECTED
      | typeof PolisErrors.NOT_MEMBER
    >
  > {
    return this.changeOpen(at, (draft, emit) => {
      if (this.isLedBy(personId)) return PolisErrors.LEADER_PROTECTED.err();
      if (!this.hasMember(personId)) return PolisErrors.NOT_MEMBER.err();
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
      | typeof PolisErrors.CLOSED
      | typeof PolisErrors.NOT_MEMBER
      | typeof PolisErrors.ORGANIZER_ALREADY
      | typeof PolisErrors.ORGANIZER_NEEDS_VOICE
    >
  > {
    return this.changeOpen(at, (draft, emit) => {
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

  /**
   * Входит автор записи — организатор родителя, право `canEnter`: теперь он
   * обычный организатор с голосом. О членстве и голосе отдельных записей нет.
   * Закрытый полис вход принимает: иначе его итоги назвать было бы некому.
   */
  enter(
    { from, basis }: EnterPolis,
    by: string,
    at: Timestamp,
  ): Result<void, ErrorOf<typeof PolisErrors.ORGANIZER_ALREADY>> {
    return this.change(at, (draft, emit) => {
      const member = memberOf(draft, by);
      if (member?.organizerSince !== undefined) {
        return PolisErrors.ORGANIZER_ALREADY.err();
      }
      const said = nextRecord(draft, by, at);
      if (member) {
        member.voiceSince ??= at;
        member.organizerSince = at;
      } else {
        const days = { since: at, voiceSince: at, organizerSince: at };
        draft.members.push({ personId: by, ...days });
      }
      endByAcceptance(draft, by, { at, basis, record: said.no });
      emit(PolisEvents.entered.make({ ...said, personId: by, from, basis }));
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
      | typeof PolisErrors.CLOSED
      | typeof PolisErrors.LEADER_PROTECTED
      | typeof PolisErrors.ORGANIZER_ABSENT
    >
  > {
    return this.changeOpen(at, (draft, emit) => {
      if (this.isLedBy(personId)) return PolisErrors.LEADER_PROTECTED.err();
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
      | typeof PolisErrors.CLOSED
      | typeof PolisErrors.LEADER_SAME
      | typeof PolisErrors.ORGANIZER_ABSENT
    >
  > {
    return this.changeOpen(at, (draft, emit) => {
      if (this.isLedBy(personId)) return PolisErrors.LEADER_SAME.err();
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

  openEnrollment(
    by: string,
    at: Timestamp,
  ): Result<
    void,
    ErrorOf<typeof PolisErrors.CLOSED | typeof PolisErrors.ENROLLMENT_OPEN>
  > {
    return this.changeOpen(at, (draft, emit) => {
      if (draft.enrollmentOpen) return PolisErrors.ENROLLMENT_OPEN.err();
      draft.enrollmentOpen = true;
      emit(PolisEvents.enrollmentOpened.make(nextRecord(draft, by, at)));
      return ok();
    });
  }

  /** Нынешние участники остаются. */
  closeEnrollment(
    by: string,
    at: Timestamp,
  ): Result<
    void,
    ErrorOf<typeof PolisErrors.CLOSED | typeof PolisErrors.ENROLLMENT_CLOSED>
  > {
    return this.changeOpen(at, (draft, emit) => {
      if (!draft.enrollmentOpen) return PolisErrors.ENROLLMENT_CLOSED.err();
      draft.enrollmentOpen = undefined;
      emit(PolisEvents.enrollmentClosed.make(nextRecord(draft, by, at)));
      return ok();
    });
  }

  /** Вступает автор записи, пока набор открыт. */
  join(
    periodId: string,
    by: string,
    at: Timestamp,
    happened?: Happened,
  ): Result<
    void,
    | ErrorOf<typeof PolisErrors.CLOSED | typeof PolisErrors.ENROLLMENT_CLOSED>
    | ErrorOf<
        | typeof PolisErrors.ALREADY_MEMBER
        | typeof PolisErrors.ALREADY_PARTICIPANT
        | typeof PolisErrors.PERIOD_DAY_EARLY
        | typeof PolisErrors.PERIOD_ID_TAKEN
      >
  > {
    const free = this.canBegin(by, periodId);
    if (!free.ok) return free;
    return this.changeOpen(at, (draft, emit) => {
      if (!draft.enrollmentOpen) return PolisErrors.ENROLLMENT_CLOSED.err();
      const day = follows(happened, lastEndOf(draft, by));
      if (!day.ok) return day;
      const said = nextRecord(draft, by, at);
      const came = { at, how: 'joined', happened, record: said.no } as const;
      begin(draft, by, { periodId, came });
      const about = { personId: by, periodId, happened };
      emit(PolisEvents.participantJoined.make({ ...said, ...about }));
      return ok();
    });
  }

  /** Добавить можно и при закрытом наборе; приложение само — с причиной. */
  addParticipant(
    { personId, periodId, ...why }: AddParticipant,
    by: Author,
    at: Timestamp,
  ): Result<
    void,
    ErrorOf<
      | typeof PolisErrors.BASIS_REQUIRED
      | typeof PolisErrors.CLOSED
      | typeof PolisErrors.ALREADY_MEMBER
      | typeof PolisErrors.ALREADY_PARTICIPANT
      | typeof PolisErrors.PERIOD_DAY_EARLY
      | typeof PolisErrors.PERIOD_ID_TAKEN
    >
  > {
    const reason = explained(by, why);
    if (!reason.ok) return reason;
    const free = this.canBegin(personId, periodId);
    if (!free.ok) return free;
    return this.changeOpen(at, (draft, emit) => {
      const day = follows(why.happened, lastEndOf(draft, personId));
      if (!day.ok) return day;
      const said = nextRecord(draft, by, at);
      const came = { at, how: 'added', ...why, record: said.no } as const;
      begin(draft, personId, { periodId, came });
      const about = { personId, periodId, ...why };
      emit(PolisEvents.participantAdded.make({ ...said, ...about }));
      return ok();
    });
  }

  /** Уходит автор записи; назван прежний период — нынешний цел. */
  leaveParticipation(
    { periodId: named, ...why }: LeaveParticipation,
    by: string,
    at: Timestamp,
  ): Result<
    void,
    ErrorOf<
      | typeof PolisErrors.NOT_PARTICIPANT
      | typeof PolisErrors.PERIOD_DAY_EARLY
      | typeof PolisErrors.PERIOD_ENDED
      | typeof PolisErrors.PERIOD_NOT_FOUND
    >
  > {
    return this.change(at, (draft, emit) => {
      const period = periodToEnd(draft, by, named);
      if (!period.ok) return period;
      const day = follows(why.happened, period.value.came);
      if (!day.ok) return day;
      const said = nextRecord(draft, by, at);
      period.value.gone = { at, how: 'left', ...why, record: said.no };
      const { periodId } = period.value;
      const about = { personId: by, periodId, ...why };
      emit(PolisEvents.participantLeft.make({ ...said, ...about }));
      return ok();
    });
  }

  /**
   * То же решает организатор или приложение-хозяин. Период — раньше закрытости:
   * опоздавший повтор услышит «закончен», а не «полис закрыт».
   */
  endParticipation(
    { personId, periodId: named, ...why }: EndParticipation,
    by: Author,
    at: Timestamp,
  ): Result<
    void,
    ErrorOf<
      | typeof PolisErrors.CLOSED
      | typeof PolisErrors.NOT_PARTICIPANT
      | typeof PolisErrors.PERIOD_DAY_EARLY
      | typeof PolisErrors.PERIOD_ENDED
      | typeof PolisErrors.PERIOD_NOT_FOUND
    >
  > {
    return this.change(at, (draft, emit) => {
      const period = periodToEnd(draft, personId, named);
      if (!period.ok) return period;
      if (this.isClosed) return PolisErrors.CLOSED.err();
      const day = follows(why.happened, period.value.came);
      if (!day.ok) return day;
      const said = nextRecord(draft, by, at);
      period.value.gone = { at, how: 'ended', ...why, record: said.no };
      const { periodId } = period.value;
      const about = { personId, periodId, ...why };
      emit(PolisEvents.participationEnded.make({ ...said, ...about }));
      return ok();
    });
  }

  /** Итог у человека один, его называют и ушедшему; периода не заканчивает. Приложение само — с причиной. */
  setOutcome(
    { personId, outcome, ...why }: OutcomeDecision,
    by: Author,
    at: Timestamp,
  ): Result<
    void,
    ErrorOf<
      | typeof PolisErrors.BASIS_REQUIRED
      | typeof PolisErrors.NOT_PARTICIPANT
      | typeof PolisErrors.OUTCOME_SAME
    >
  > {
    const reason = explained(by, why);
    if (!reason.ok) return reason;
    return this.change(at, (draft, emit) => {
      const participant = participantOf(draft, personId);
      if (!participant) return PolisErrors.NOT_PARTICIPANT.err();
      const was = { outcome: participant.outcome?.text ?? null };
      if (was.outcome === outcome) return PolisErrors.OUTCOME_SAME.err();
      const { happened } = why;
      const own = { ...authorFields(by), ...(happened && { happened }) };
      participant.outcome = { text: outcome, at, ...own };
      const said = { ...nextRecord(draft, by, at), personId, ...why };
      emit(PolisEvents.outcomeSet.make({ ...said, outcome, was }));
      return ok();
    });
  }

  /**
   * Новые слова основания — своей записью; причину участия и закрытия полис
   * хранит и сам, она меняется вместе с записью. Что было, называет вызывающий
   * по событиям. Что исправляет автор, решает право `canCorrect`.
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
      const steps = (draft.participants ?? [])
        .flatMap(({ periods }) => periods)
        .flatMap(({ came, gone }) => [came, gone]);
      const step = [...steps, draft.closed].find(
        (one) => one?.record === record,
      );
      if (step) step.basis = basis;
      const said = { ...nextRecord(draft, by, at), ...words };
      emit(PolisEvents.wordsCorrected.make({ ...said, was: { text: was } }));
      return ok();
    });
  }

  /**
   * Берёт людей закрытого полиса: чужой становится членом, член без голоса
   * получает голос, если он был там; остальные — как были, без записи. Закрытый
   * берёт тоже.
   */
  take(
    { people, from, basis }: TakePeople,
    by: string,
    at: Timestamp,
  ): Result<readonly MovedPerson[], never> {
    const moved = people.flatMap(({ personId, voice }) => {
      const member = memberOf(this.state, personId);
      const gains = !member || (voice && member.voiceSince === undefined);
      return gains ? [{ personId, voice }] : [];
    });
    if (moved.length === 0) return ok(moved);
    return this.change(at, (draft, emit) => {
      for (const { personId, voice } of moved) {
        const voiceSince = voice ? at : undefined;
        const member = memberOf(draft, personId);
        if (member) member.voiceSince = voiceSince;
        else draft.members.push({ personId, since: at, voiceSince });
        const said = nextRecord(draft, by, at);
        endByAcceptance(draft, personId, { at, basis, record: said.no });
        const about = { personId, voice, from, basis };
        emit(PolisEvents.moved.make({ ...said, ...about }));
      }
      return ok(moved);
    });
  }

  /** Закрывает и набор; люди остаются, как были. Уже закрыт — смотрит `PolisClosing`. */
  close(
    basis: string,
    by: string,
    at: Timestamp,
    happened?: Happened,
  ): Result<void, never> {
    return this.change(at, (draft, emit) => {
      const said = nextRecord(draft, by, at);
      draft.enrollmentOpen = undefined;
      draft.closed = { at, basis, happened, record: said.no };
      emit(PolisEvents.closed.make({ ...said, basis, happened }));
      return ok();
    });
  }

  summary(): PolisSummary {
    const members = this.members();
    const withVoice = members.filter((member) => member.voice).length;
    const { enrollmentOpen, formerNames } = this.state;
    return {
      ...this.heading(),
      ...(formerNames.length > 0 && { formerNames: [...formerNames] }),
      enrollmentOpen,
      withVoice,
      withoutVoice: members.length - withVoice,
    };
  }

  details(): PolisDetails {
    const { description, voicePath, enrollmentOpen, happened } = this.state;
    return {
      ...this.heading(),
      happened,
      enrollmentOpen,
      description,
      voicePath,
      members: this.members(),
    };
  }

  /** Все участники, и ушедшие, в порядке первого прихода. */
  participants(): PolisParticipant[] {
    return (this.state.participants ?? []).map(participationOf);
  }

  /** Участие одного человека; нет — он здесь не участвовал. */
  participation(personId: string): PolisParticipant | undefined {
    const participant = participantOf(this.state, personId);
    return participant && participationOf(participant);
  }

  /**
   * Может ли начаться период с этим id. Id — раньше всего: повтор услышит
   * «уже так», даже если человек с тех пор ушёл или стал членом.
   */
  private canBegin(
    personId: string,
    periodId: string,
  ): Result<
    void,
    ErrorOf<
      | typeof PolisErrors.ALREADY_MEMBER
      | typeof PolisErrors.ALREADY_PARTICIPANT
      | typeof PolisErrors.PERIOD_ID_TAKEN
    >
  > {
    const { participants = [] } = this.state;
    const periods = participants.flatMap((participant) => participant.periods);
    if (periods.some((period) => period.periodId === periodId)) {
      return PolisErrors.PERIOD_ID_TAKEN.err({ periodId });
    }
    if (this.hasMember(personId)) return PolisErrors.ALREADY_MEMBER.err();
    if (openPeriodOf(this.state, personId)) {
      return PolisErrors.ALREADY_PARTICIPANT.err();
    }
    return ok();
  }

  /** Перемена, которой закрытый полис уже не принимает. */
  private changeOpen<R extends Result<void, DomainError>>(
    at: Timestamp,
    act: Parameters<typeof this.change<R>>[1],
  ): R | Err<ErrorOf<typeof PolisErrors.CLOSED>> {
    return this.isClosed ? PolisErrors.CLOSED.err() : this.change(at, act);
  }

  private isLedBy(personId: string): boolean {
    return this.state.leaderId === personId;
  }

  private heading() {
    const { uuid: polisId, createdAt: since, ...now } = this.state;
    const { name, leaderId, ownerApp, closed: end } = now;
    const { kind, parentId } = this;
    const closed = end && {
      at: end.at,
      basis: end.basis,
      happened: end.happened,
    };
    const place = { polisId, name, kind, parentId };
    return { ...place, ownerApp, closed, since, leaderId };
  }

  private members(): PolisMember[] {
    return this.state.members.map(({ personId, since, ...from }) => {
      const { voiceSince, organizerSince } = from;
      const voice = voiceSince !== undefined;
      return { personId, since, voice, voiceSince, organizerSince };
    });
  }
}

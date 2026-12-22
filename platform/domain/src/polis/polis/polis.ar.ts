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
  CreatePolis,
  PolisDetails,
  PolisHistoryRecord,
  PolisMember,
  PolisSummary,
} from './polis.ar.types';
import { PolisErrors } from './polis.errors';
import { PolisEvents } from './polis.events';
import { PolisState } from './polis.state';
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
    return {
      ...this.heading(),
      description: this.state.description,
      voicePath: this.voicePath(),
      members: this.members(),
    };
  }

  history(): readonly PolisHistoryRecord[] {
    return this.state.records.map((record) => {
      const { no, kind, at, by } = record;
      const text = record.kind === 'registered' ? record.name : record.text;
      return { no, kind, at, by, text };
    });
  }

  /** Все, кого называют компания и её история; повторы возможны. */
  peopleIds(): readonly string[] {
    return [this.state.leaderId, ...this.state.records.map((r) => r.by)];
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

  private members(): readonly PolisMember[] {
    const { at, by } = this.state.records[0];
    return [{ personId: by, since: at, voice: true }];
  }
}

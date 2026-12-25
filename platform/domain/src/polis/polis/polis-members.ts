import type { Timestamp } from 'dmg-core';
import type { PolisMembership } from './polis.ar.types';
import type { PolisRecordVo } from './polis.state';

/**
 * Состав компании по её записям: кто член и с какого дня, у кого голос и с
 * какого дня.
 * Вернувшийся — член со дня последнего приёма, прежний голос не возвращается.
 */
export class PolisMembers {
  private readonly since = new Map<string, Timestamp>();
  private readonly voices = new Map<string, Timestamp>();

  constructor(records: readonly PolisRecordVo[]) {
    for (const record of records) this.apply(record);
  }

  has(personId: string): boolean {
    return this.since.has(personId);
  }

  hasVoice(personId: string): boolean {
    return this.voices.has(personId);
  }

  /** Все члены в порядке вступления. */
  list(): readonly PolisMembership[] {
    return [...this.since].map(([personId, since]) => ({
      personId,
      since,
      voice: this.hasVoice(personId),
      voiceSince: this.voices.get(personId),
    }));
  }

  private apply(record: PolisRecordVo): void {
    switch (record.kind) {
      case 'registered':
        this.join(record.by, record.at, true);
        break;
      case 'accepted':
        this.join(record.personId, record.at, record.voice);
        break;
      case 'voiceGranted':
        this.voices.set(record.personId, record.at);
        break;
      case 'voiceRevoked':
        this.voices.delete(record.personId);
        break;
      case 'excluded':
        this.part(record.personId);
        break;
      case 'left':
        this.part(record.by);
        break;
    }
  }

  private join(personId: string, at: Timestamp, voice: boolean): void {
    this.since.set(personId, at);
    if (voice) this.voices.set(personId, at);
  }

  private part(personId: string): void {
    this.since.delete(personId);
    this.voices.delete(personId);
  }
}

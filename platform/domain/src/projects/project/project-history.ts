import type { Timestamp } from 'dmg-core';
import type { ProjectHistoryRecord } from './project.ar.types';
import type { ProjectRecordVo } from './project.state';
import { ProjectPlan } from './project-plan';
import { ProjectTexts } from './project-texts';

/** История для чтения: слова — нынешние, у перемены — что было до неё. */
export class ProjectHistory {
  private readonly texts: ProjectTexts;

  constructor(private readonly records: readonly ProjectRecordVo[]) {
    this.texts = new ProjectTexts(records);
  }

  /** Записи с мига `since`, включая его; не назван — все. */
  list(since: Timestamp = 0): readonly ProjectHistoryRecord[] {
    return this.records.flatMap((record, index) =>
      record.at >= since ? [this.read(record, index)] : [],
    );
  }

  private read(record: ProjectRecordVo, index: number): ProjectHistoryRecord {
    const { texts } = this;
    switch (record.kind) {
      case 'stageChanged': {
        const { name, result, check } = record;
        const stage = this.planBefore(index).stage(record.stage);
        return {
          ...record,
          reason: texts.words(record, 'reason'),
          was: {
            name: name && stage?.name,
            result: result && stage?.result,
            check: check && stage?.check,
          },
        };
      }
      case 'stageDueMoved': {
        const stage = this.planBefore(index).stage(record.stage);
        return {
          ...record,
          due: record.due ?? undefined,
          reason: texts.words(record, 'reason'),
          was: { due: stage?.due },
        };
      }
      case 'stageSplit':
      case 'stageRemoved':
        return { ...record, reason: texts.words(record, 'reason') };
      case 'stageSubmitted':
        return {
          ...record,
          ready: texts.words(record, 'ready'),
          where: texts.words(record, 'where'),
        };
      case 'stageAccepted':
      case 'stageReturned':
        return { ...record, words: texts.words(record, 'words') };
      case 'wordsCorrected': {
        const before = new ProjectTexts(this.records.slice(0, index));
        const words = before.find(record.record, record.field);
        return { ...record, was: { text: words?.text ?? record.text } };
      }
      default:
        return { ...record };
    }
  }

  private planBefore(index: number): ProjectPlan {
    return new ProjectPlan(this.records.slice(0, index));
  }
}

import type { Timestamp } from 'dmg-core';
import type { ProjectHistoryRecord, ProjectNow } from './project.ar.types';
import type { ProjectRecordVo, ProjectState } from './project.state';
import { ProjectPlan } from './project-plan';
import { ProjectProfile } from './project-profile';
import { ProjectTexts } from './project-texts';

/** История для чтения: слова — нынешние, у перемены — что было до неё. */
export class ProjectHistory {
  private readonly texts: ProjectTexts;

  constructor(private readonly records: ProjectState['records']) {
    this.texts = new ProjectTexts(records);
  }

  /** Записи с мига `since`, включая его; не назван — все. */
  list(since: Timestamp = 0): readonly ProjectHistoryRecord[] {
    // План и проект идут вместе с чтением: у записи они такие, какими были до
    // неё. Пропущенные из-за `since` записи их тоже меняют.
    const plan = new ProjectPlan(this.texts);
    const profile = new ProjectProfile(this.records[0], this.texts);
    return this.records.flatMap((record, index) => {
      const read =
        record.at >= since
          ? [this.read(record, index, plan, profile.now())]
          : [];
      plan.apply(record);
      profile.apply(record);
      return read;
    });
  }

  private read(
    record: ProjectRecordVo,
    index: number,
    plan: ProjectPlan,
    project: ProjectNow,
  ): ProjectHistoryRecord {
    const { texts } = this;
    switch (record.kind) {
      case 'changed': {
        const { name, result, customer, due } = record;
        return {
          ...record,
          reason: texts.words(record, 'reason'),
          was: {
            name: name && project.name,
            result: result && project.result,
            customer:
              customer === undefined ? undefined : (project.customer ?? null),
            due: due === undefined ? undefined : (project.due ?? null),
          },
        };
      }
      case 'managerAssigned':
        return {
          ...record,
          reason: texts.words(record, 'reason'),
          was: { managerId: project.managerId },
        };
      case 'stageChanged': {
        const { name, result, check } = record;
        const stage = plan.stage(record.stage);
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
        const stage = plan.stage(record.stage);
        return {
          ...record,
          due: record.due ?? undefined,
          reason: texts.words(record, 'reason'),
          was: { due: stage?.due },
        };
      }
      case 'stageSplit':
      case 'stageRemoved':
      case 'repoDisconnected':
      case 'stopped':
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
}

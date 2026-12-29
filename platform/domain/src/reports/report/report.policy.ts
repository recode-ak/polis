import { PolicyDef, type ReadonlyAr, Rule } from 'dmg-core';
import type { WeekReportAr } from '../week-report/week-report.ar';
import type { PolisPeople } from './polis-people';
import type { ReportAr } from './report.ar';

type Subject = { readonly uuid: string };

/** Контекст права писать: кто сейчас в полисе. */
export type WriteCtx = { readonly people: PolisPeople };

/** Контекст права на написанное: полис не нужен, прав в нём не спрашивают. */
export type ReportCtx = {
  readonly report: ReadonlyAr<ReportAr> | ReadonlyAr<WeekReportAr>;
};

export const ReportPolicy = PolicyDef.define({
  name: 'report',
  label: 'Права на отчёт',
  description:
    'Человек пишет отчёт только о себе — член полиса или его нынешний участник; за полис пишет само приложение, которое его ведёт. Исправляет и стирает только тот, кто записал: человек — и уйдя из полиса, приложение — без человека и после смены хозяина; организатору чужое не открыто.',
  rules: {
    canWrite: Rule.of({
      name: 'canWrite',
      label: 'Член или участник полиса',
      denyMessage:
        'Написать отчёт о своей работе может член полиса или его нынешний участник: посторонний и ушедший — нет. Кто в полисе, скажут getPolis и getParticipants.',
      check: ({ uuid }: Subject, { people }: WriteCtx) => people.includes(uuid),
    }),
    /** Приложение без человека сверяет сама операция: субъекта у него нет. */
    canAmend: Rule.of({
      name: 'canAmend',
      label: 'Записавший отчёт',
      denyMessage:
        'Исправить и стереть отчёт может только тот, кто его записал: записал человек — он сам, записало приложение — оно, своим действием, без человека.',
      check: ({ uuid }: Subject, { report }: ReportCtx) => report.isBy(uuid),
    }),
  },
});

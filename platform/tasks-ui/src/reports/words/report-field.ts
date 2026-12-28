import { ExternalWriteReportUcDef } from '@polis/domain/reports/contract';
import * as v from 'valibot';
import { MAX_REASON } from '../../words/task-words';

/** Операции берут и длиннее; здесь — сколько экран записи покажет целиком. */
export const ReportField = v.pipe(
  ExternalWriteReportUcDef.input.entries.text,
  v.maxLength(MAX_REASON),
);

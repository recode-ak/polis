import { JobDef } from 'dmg-core';
import {
  ConfirmRecordedUcDef,
  ListParsedWorkUcDef,
} from '../../../artifacts/contract';
import { GetProjectUcDef } from '../../../projects/contract';
import { WorkArDef } from '../work.ar';

/**
 * Не раз в минуту: чтение у соседа пишет строку журнала, даже когда забирать
 * нечего.
 */
export const RECORD_WORK_INTERVAL_MS = 5 * 60_000;

export const RecordWorkJobDef = JobDef.define({
  name: 'recordWork',
  label: 'Записать работу',
  description:
    'Раз в пять минут забирает у «Артефактов» разобранное и заводит по записи на кусок — в стадии, которую назвал агент, а не назвал или её нет в плане — в единственной идущей, начатой раньше этой работы, — затем подтверждает записанное. Запись уже есть, а время её ходов поправлено — меняет время, слова и стадия прежние. Сбой посередине лечит следующий проход: номер записи равен номеру куска, поэтому второй записи не будет.',
  schedule: { kind: 'interval', intervalMs: RECORD_WORK_INTERVAL_MS },
  scans: [WorkArDef],
  calls: [ListParsedWorkUcDef, GetProjectUcDef, ConfirmRecordedUcDef],
  emits: [],
});

import { JobDef } from 'dmg-core';
import { GetPolisUcDef } from '../../../polis/contract';
import {
  CloseAppTaskUcDef,
  OpenAppTaskUcDef,
} from '../../../projects/contract';
import { RoundArDef } from '../round.ar';
import { RoundNoticeEvents } from '../round-notice.events';

export const CLOSE_DUE_ROUNDS_INTERVAL_MS = 60_000;

export const CloseDueRoundsJobDef = JobDef.define({
  name: 'closeDueRounds',
  label: 'Закончить круги',
  description:
    'Раз в минуту записывает конец кругам, у которых вышел срок, шлёт весть и снимает задачи. Заодно доводит задачи, которые отстали: круг открыт, а задачи нет; человек закончил или круг закрыт, а задача висит. Берёт каталог данных на каждый круг отдельно и между ними отпускает его людям. Модель ему не нужна.',
  schedule: { kind: 'interval', intervalMs: CLOSE_DUE_ROUNDS_INTERVAL_MS },
  scans: [RoundArDef],
  calls: [GetPolisUcDef, OpenAppTaskUcDef, CloseAppTaskUcDef],
  emits: [RoundNoticeEvents.closed],
});

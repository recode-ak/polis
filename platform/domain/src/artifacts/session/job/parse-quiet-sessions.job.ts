import { JobDef } from 'dmg-core';
import { GetProjectUcDef } from '../../../projects/contract';
import { SessionArDef } from '../session.ar';

export const PARSE_QUIET_SESSIONS_INTERVAL_MS = 60_000;

export const ParseQuietSessionsJobDef = JobDef.define({
  name: 'parseQuietSessions',
  label: 'Разобрать затихшее',
  description:
    'Раз в минуту берёт сессии, где 15 минут ничего нового или работа тянется дольше четырёх часов, делит накопленное на куски — по одному на запись агента (подряд об одном проекте — на все вместе), а без неё на проект — и просит модель назвать тему, что изменилось, что мешает и подробности. Модель получает имя и результат проекта, его темы за 14 дней — чтобы то же дело звалось так же — запись агента и очищенные слова куска. Не ответила или ответила не так — кусок ждёт минуту, две, четыре, до часа. Кусок без записи, где файлов проекта не касались, модели не отдаётся: у него останется только время.',
  schedule: { kind: 'interval', intervalMs: PARSE_QUIET_SESSIONS_INTERVAL_MS },
  scans: [SessionArDef],
  calls: [GetProjectUcDef],
  emits: [],
});

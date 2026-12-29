# Каркас прошлой пробы и к нему операция из connect-minutes.md. Зовёт run.sh.
import pathlib
prev = pathlib.Path(__file__).resolve().parents[3] / '2026-12-29-release-v0.21.0/probes/install/wire.py'
exec(prev.read_text())

write(f'{domain}/shop/order/uc/send-minutes.uc.ts', head + '''import { PolisErrors } from '../../../polis/contract';
import { ProjectErrors } from '../../../projects/contract';
import { ListReportsUcDef, RecordAppReportUcDef, ReportErrors, ReviseReportUcDef } from '../../../reports/contract';
''' + tail + '''
export const SendMinutesUcDef = UseCaseDef.define({
  name: 'sendMinutes', label: 'Отдать день', description: 'Отчёт за день и досланные к нему минуты', type: 'command',
  aggregate: OrderArDef,
  callers: ['system'],
  policy: allowAll,
  input: v.object({ polisId: F.uuid('полиса'), reportId: F.uuid('отчёта') }),
  output: v.object({ minutes: v.pipe(v.array(v.number()), v.description('Минуты отчёта: до правки и сейчас')) }),
  errors: [
    PolisErrors.NOT_FOUND, ProjectErrors.NOT_FOUND, ProjectErrors.HAS_OWN_POLIS, ReportErrors.ID_TAKEN, ReportErrors.ERASED,
    ReportErrors.GOAL_ELSEWHERE, ReportErrors.DAY_LATE, ReportErrors.NOT_FOUND, ReportErrors.NOT_SUMMARY, ReportErrors.NO_MINUTES,
    ReportErrors.NOTHING_CHANGED,
  ],
  emits: [],
  calls: [RecordAppReportUcDef, ReviseReportUcDef, ListReportsUcDef],
});
''')
with open(f'{domain}/shop/contract.ts', 'a') as c: c.write("export { SendMinutesUcDef } from './order/uc/send-minutes.uc';\n")
impl('send-minutes', 'SendMinutesUc', {'reports': ['ListReportsUcDef', 'RecordAppReportUcDef', 'ReviseReportUcDef']}, '''    const { polisId, reportId } = input;
    const [day, text] = ['2026-06-02', 'Занимались двое'];
    const sent = await this.call(RecordAppReportUcDef, { reportId, polisId, day, text, minutes: 60 }, caller, trace);
    if (!sent.ok) return sent;
    const revised = await this.call(ReviseReportUcDef, { reportId, text, minutes: 90 }, caller, trace);
    if (!revised.ok) return revised;
    const read = await this.call(ListReportsUcDef, { polisId, from: day, to: day, timeZone: 'Asia/Oral' }, caller, trace);
    if (!read.ok) return read;
    const minutes = read.value.entries.flatMap(({ words }) =>
      [...(words?.previous ?? []), ...(words ? [words] : [])].flatMap(({ minutes }) => minutes ?? []));
    return ok({ shown: { minutes } });
''')
f = f'{assembly}/open-polis.test.ts'
sub(f, "      openPolis: {\n", "      openPolis: {\n        app: 'open-school',\n")
sub(f, "name: 'Бюро', leader", "name: 'Бюро', ownerApp: 'open-school', leader")
sub(f, 'MarkGoalUcDef, ShopModuleDef', 'MarkGoalUcDef, SendMinutesUcDef, ShopModuleDef')
sub(f, "import { UserCaller } from 'dmg-core';", "import { SystemCaller, UserCaller } from 'dmg-core';")
sub(f, "  const show = ShowWorkUcDef", '''  const send = SendMinutesUcDef.command({ polisId, reportId: crypto.randomUUID() });
  const day = expectOk(await app.api.dispatch(ShopModuleDef, send, new SystemCaller({ module: 'shop', kind: 'job', name: 'sendDay' }), testTrace()));
  expect(day).toEqual({ minutes: [60, 90] });
  const show = ShowWorkUcDef''')

# Каркас пробы v0.25.0: приложение ещё и читает недели и их час. Зовёт run.sh.
import pathlib
nested = pathlib.Path(__file__).resolve().parents[3] / '2026-12-30-release-v0.25.0/probes/install/wire.py'
exec(nested.read_text().replace('__file__', repr(str(nested))))

f = f'{domain}/shop/order/uc/show-work.uc.ts'
sub(f, 'GetSummaryTimeUcDef, ListDaySummariesUcDef }', 'GetSummaryTimeUcDef, GetWeekTimeUcDef, ListDaySummariesUcDef, ListWeeksUcDef }')
sub(f, "hour: F.int('Час итога'),", "hour: F.int('Час итога'), weeks: F.int('Недель'), weekday: F.int('День недели'),")
sub(f, 'GetSummaryTimeUcDef, GetReportingMarkUcDef]', 'GetSummaryTimeUcDef, GetReportingMarkUcDef, ListWeeksUcDef, GetWeekTimeUcDef]')
f = f'{backend}/order/uc/show-work.uc.ts'
sub(f, 'GetSummaryTimeUcDef, ListDaySummariesUcDef }', 'GetSummaryTimeUcDef, GetWeekTimeUcDef, ListDaySummariesUcDef, ListWeeksUcDef }')
sub(f, '    const mark = await', '''    const weeks = await this.call(ListWeeksUcDef, { goalId: projectId, ...day }, caller, trace);
    if (!weeks.ok) return weeks;
    const weekTime = await this.call(GetWeekTimeUcDef, { polisId }, caller, trace);
    if (!weekTime.ok) return weekTime;
    const mark = await''')
sub(f, 'hour: time.value.hour,', 'hour: time.value.hour, weeks: weeks.value.weeks.length, weekday: weekTime.value.weekday,')
sub(f'{assembly}/open-polis.test.ts', 'hour: 5,', 'hour: 5, weekday: 1,')

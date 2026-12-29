# Каркас прошлой пробы; операция шлёт минуты не потока, а одного человека. Зовёт run.sh.
import pathlib
prev = pathlib.Path(__file__).resolve().parents[3] / '2026-12-29-release-v0.22.0/probes/install/wire.py'
exec(prev.read_text())

# Новый отказ правки: без него `tsc` приложения падает.
sub(f'{domain}/shop/order/uc/send-minutes.uc.ts', 'ReportErrors.NO_MINUTES,', 'ReportErrors.NO_MINUTES, ReportErrors.OVER_DAY,')
uc = next(p for p in pathlib.Path('src').rglob('send-minutes.uc.ts') if 'RecordAppReportUcDef, {' in p.read_text())
sub(uc, "const [day, text] = ['2026-06-02', 'Занимались двое'];", "const [day, text] = ['2026-06-02', 'Сдала макет'];\n    const personId = '6f1c2a7e-3b5d-4c8e-9a01-d2f4b6e8c013';")
sub(uc, '{ reportId, polisId, day, text, minutes: 60 }', '{ reportId, polisId, day, personId, text, minutes: 60 }')

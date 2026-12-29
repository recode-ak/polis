# Каркас пробы v0.21.0: работа дела — вместе с вложенными, снятый отказ не перечислен. Зовёт run.sh.
import pathlib
prev = pathlib.Path(__file__).resolve().parents[3] / '2026-12-29-release-v0.21.0/probes/install/wire.py'
exec(prev.read_text())

sub(f'{domain}/shop/order/uc/split-goal.uc.ts', ' ProjectErrors.PLAN_BUSY,', '')
sub(f'{backend}/order/uc/show-work.uc.ts', 'GetProjectWorkUcDef, { projectId }', 'GetProjectWorkUcDef, { projectId, nested: true }')
sub(f'{assembly}/open-polis.test.ts', ', stages: []', '')

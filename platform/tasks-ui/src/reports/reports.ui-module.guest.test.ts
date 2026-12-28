import { describe, expect, it } from 'bun:test';
import { MemoryLogger } from 'dmg-core/testing';
import { AppCodeLoaders } from 'dmg-ui';
import { RuntimeKit } from 'dmg-ui/testing/fixtures';
import {
  MyReportsScreenDef,
  NewReportScreenDef,
  ReportScreenDef,
} from '../index';
import { CONTEXT, inDecember } from '../tasks-ui.fixture';
import { DONE, DoneUiSetDef, reportId } from './reports.fixture';

inDecember();

const day = '2026-12-27';

// Человек ещё не вошёл: спрашивать не о ком, polis не зовём.
describe('гость', () => {
  const open = async (
    address: Parameters<RuntimeKit['runtime']['open']>[0],
  ) => {
    const kit = new RuntimeKit(
      AppCodeLoaders.ofSet(DoneUiSetDef, DONE.codes(new MemoryLogger())),
    );
    const shown = await kit.runtime.open(
      address,
      RuntimeKit.options({ ...CONTEXT, subject: undefined }),
    );
    return { calls: kit.ucs.calls, view: JSON.stringify(shown.view()) };
  };

  it('своих записей нет', async () => {
    const { calls, view } = await open(MyReportsScreenDef.at({}));

    expect(calls).toEqual([]);
    expect(view).toContain('"reports":[]');
  });

  it('записать негде', async () => {
    const { calls, view } = await open(
      NewReportScreenDef.at({ reportId: reportId('а'), day }),
    );

    expect(calls).toEqual([]);
    expect(view).toContain('"places":[]');
  });

  it('запись по ссылке — «такой нет»', async () => {
    const { calls, view } = await open(
      ReportScreenDef.at({ reportId: reportId('а'), day }),
    );

    expect(calls).toEqual([]);
    expect(view).toContain('REPORT_NOT_FOUND');
  });
});

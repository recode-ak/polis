import { GuestCaller, type Identified } from 'dmg-core';
import { ApiApp, type AppMode } from 'dmg-core/app';
import { testAppContext, testTrace } from 'dmg-core/testing';
import { type OpenPolisSource, polis } from './index';
import {
  GetPolisHistoryUcDef,
  GetPolisUcDef,
  ListPolisesUcDef,
  PolisModuleDef,
} from './polis';

const guest = new GuestCaller<Identified>();

/** Приложение-потребитель: спрашивает компанию гостем, как бот. */
export function consumer(source: OpenPolisSource, mode: AppMode = 'test') {
  const { app, logs, oplog, setNow } = testAppContext({ mode });
  const api = new ApiApp<Identified>(app, [polis(source)]);
  return {
    logs,
    operations: oplog.records,
    setNow,
    polis: (input: { polisId: string } | { name: string }) =>
      api.dispatch(
        PolisModuleDef,
        GetPolisUcDef.command(input),
        guest,
        testTrace(),
      ),
    history: (polisId: string) =>
      api.dispatch(
        PolisModuleDef,
        GetPolisHistoryUcDef.command({ polisId }),
        guest,
        testTrace(),
      ),
    list: () =>
      api.dispatch(
        PolisModuleDef,
        ListPolisesUcDef.command({}),
        guest,
        testTrace(),
      ),
  };
}

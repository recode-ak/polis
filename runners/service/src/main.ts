#!/usr/bin/env bun
/**
 * Точка входа сервиса (D-50): окружение → данные читаются → порт; `process` —
 * только здесь (ARC-09). Остановка — по сигналу, начатые запросы дорабатывают.
 *
 *   APP_DATA_DIR=data APP_PORT=4530 USERS_URL=http://127.0.0.1:4519 \
 *     bun runners/service/src/main.ts
 */

import { App, EXIT_CONFIG, FEED_OFF, MODEL_OFF } from '@polis/assembly';
import { ConsoleLogger } from 'dmg-core/app';
import { IntakeServer } from './intake-server';
import { PolisServer } from './polis-server';
import { INTAKE_OFF, ServiceEnv } from './service-env';

async function start(): Promise<void> {
  const vars = new ServiceEnv(process.env);
  const env = vars.toAppEnv();
  const port = vars.port();
  const spec = vars.intake();
  const logger = new ConsoleLogger();
  const app = new App(env, { logger });
  const companies = await app.checkData();
  await app.openData();
  const server = PolisServer.start(app, port, logger);
  const intake = spec && IntakeServer.start(app, spec, logger);
  const unsubscribe = app.start();
  const stop = async () => {
    await Promise.all([server.stop(), intake?.stop()]);
    await stopJobs?.();
    // Ждёт только начатую партию вестей: остальные уйдут после запуска.
    await stopSending?.();
    unsubscribe();
    process.exit(0);
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
  console.log(`open-polis: ${server.url}, компаний — ${companies}`);
  if (intake) {
    console.log(
      `приём сессий: ${intake.url}, ключей — ${spec.keys.size}, ведут дела — ${spec.keys.leadingSize}`,
    );
  } else logger.warn('intake', INTAKE_OFF);
  const stopJobs = app.hasModel ? app.startJobs() : undefined;
  if (!stopJobs) logger.warn('jobs', MODEL_OFF);
  const stopSending = app.startSending();
  if (!stopSending) logger.warn('feed', FEED_OFF);
}

// Не поднялся — причина в настройке или данных: сообщение без стека.
try {
  await start();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  // Не exitCode: один порт мог уже слушать, и процесс остался бы жить.
  process.exit(EXIT_CONFIG);
}

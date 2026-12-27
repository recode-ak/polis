/** Вход корня сборки: приложение, его типы и окружение — для раннеров. */
export { App } from './app';
export type { AppEnv, AppPorts, CallerResolver } from './app.types';
export {
  EXIT_CONFIG,
  FEED_OFF,
  MODEL_OFF,
  RunnerEnv,
  type RunnerName,
} from './runner-env';
export type { EnvVars } from './runner-env.types';

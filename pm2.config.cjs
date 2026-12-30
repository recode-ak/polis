/**
 * Процесс сервиса под pm2; запускает и проверяет его scripts/deploy.sh
 * (порядок выкатки — docs/guides/deploy.md).
 */
module.exports = {
  apps: [
    {
      name: 'open-polis',
      // Свой Bun: ставит scripts/deploy.sh, версия — .bun-version.
      script: `${__dirname}/.tools/node_modules/.bin/bun`,
      args: 'runners/service/src/main.ts',
      interpreter: 'none',
      cwd: __dirname,
      env: {
        APP_MODE: 'production',
        APP_DATA_DIR: 'data',
        APP_PORT: '4530',
        USERS_URL: 'http://127.0.0.1:4519',
      },
      instances: 1,
      exec_mode: 'fork',
      // Начатые запросы дорабатывают: недосланный держит остановку до 12 секунд,
      // потом до 6 секунд — начатая партия событий приложениям; остальные ждут
      // запуска в outgoing.db, а о кругах анкет — в questionnaires.db.
      kill_timeout: 25_000,
      // Отказ настройки или данных: повтор не поможет.
      stop_exit_codes: [3],
      max_restarts: 10,
      restart_delay: 2000,
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    },
  ],
};

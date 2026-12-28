import { CodeLoader, CodeLoaders } from 'dmg-ui';
import { MyReportsScreenDef } from './my-reports/my-reports.screen';
import { NewReportScreenDef } from './new-report/new-report.screen';
import { ReportScreenDef } from './report/report.screen';
import { ReportsUiModuleDef } from './reports.ui-module';

/** `app` — имя, под которым приложение ведёт полисы. */
export const reportsCodes = ({ app }: { readonly app: string }): CodeLoaders =>
  CodeLoaders.of(ReportsUiModuleDef, [
    CodeLoader.screen(
      MyReportsScreenDef,
      async () =>
        new (await import('./my-reports/my-reports.scode')).MyReportsScreenCode(
          app,
        ),
    ),
    CodeLoader.screen(
      NewReportScreenDef,
      async () =>
        new (await import('./new-report/new-report.scode')).NewReportScreenCode(
          app,
        ),
    ),
    CodeLoader.screen(
      ReportScreenDef,
      async () =>
        new (await import('./report/report.scode')).ReportScreenCode(app),
    ),
  ]);

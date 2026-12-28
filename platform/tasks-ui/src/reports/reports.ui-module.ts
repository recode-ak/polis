import { UiModuleDef } from 'dmg-ui';
import { MyReportsScreenDef } from './my-reports/my-reports.screen';
import { RecordDoneStoryDef } from './my-reports/record-done.story';
import { NewReportScreenDef } from './new-report/new-report.screen';
import { ReportScreenDef } from './report/report.screen';

/**
 * Экраны отчётности. Модуль свой, а не часть `TasksUiModuleDef`: им нужна
 * «Отчётность» в `AppDef`, и у приложения без неё граф стал бы красным, UI-22.
 */
export const ReportsUiModuleDef = UiModuleDef.define({
  name: 'polisReports',
  label: 'Сделанное',
  description:
    'Что человек сделал без поручения: записать, увидеть, исправить.',
  suppliedBy: 'open-polis',
  screens: [MyReportsScreenDef, NewReportScreenDef, ReportScreenDef],
  stories: [RecordDoneStoryDef],
});

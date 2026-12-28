import { ChatViews } from 'dmg-ui/chat-ui';
import { MyReportsView } from './my-reports/my-reports.view';
import { NewReportView } from './new-report/new-report.view';
import { ReportView } from './report/report.view';
import { ReportsUiModuleDef } from './reports.ui-module';

/** Как это выглядит в беседе. */
export const reportsChatViews = ChatViews.of(ReportsUiModuleDef, [
  MyReportsView,
  NewReportView,
  ReportView,
]);

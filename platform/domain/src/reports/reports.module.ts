import { ModuleDef } from 'dmg-core';
import { PolisModuleDef } from '../polis/contract';
import { ProjectsModuleDef } from '../projects/contract';
import { UserModuleDef } from '../user/contract';
import { ReportArDef } from './report/report.ar';
import { EraseReportUcDef } from './report/uc/erase-report.uc';
import { RecordAppReportUcDef } from './report/uc/record-app-report.uc';
import { ReviseReportUcDef } from './report/uc/revise-report.uc';
import { WriteReportUcDef } from './report/uc/write-report.uc';
// gen:defs:imports

export const ReportsModuleDef = ModuleDef.define({
  name: 'reports',
  label: 'Отчётность',
  description:
    'Что сделано за день, словами: отчёт к полису или к его цели. Пишет приложение, которое ведёт полис, — о ком угодно и общий — или человек о себе; правит и стирает только записавший. Слова закрытой задачи остаются в самой задаче, часы — в «Труде»: копий здесь нет. Отчёт ничего не принимает и дела не двигает.',
  dependsOn: [
    PolisModuleDef,
    ProjectsModuleDef,
    UserModuleDef,
    // gen:defs:dependsOn
  ],
  aggregates: [
    ReportArDef,
    // gen:defs:aggregates
  ],
  useCases: [
    RecordAppReportUcDef,
    WriteReportUcDef,
    ReviseReportUcDef,
    EraseReportUcDef,
    // gen:defs:useCases
  ],
  reactions: [
    // gen:defs:reactions
  ],
  jobs: [
    // gen:defs:jobs
  ],
});

import { StoryDef } from 'dmg-ui';
import { NewReportScreenDef } from '../new-report/new-report.screen';
import { ReportScreenDef } from '../report/report.screen';
import { MyReportsScreenDef } from './my-reports.screen';

export const RecordDoneStoryDef = StoryDef.define({
  name: 'recordDone',
  label: 'Записать сделанное',
  description:
    'Человек сам пишет, что сделал без поручения, видит свои записи, исправляет и стирает.',
  callers: ['user'],
  goal: 'чтобы сделанное видели все, даже если его никто не поручал',
  start: MyReportsScreenDef,
  screens: [MyReportsScreenDef, NewReportScreenDef, ReportScreenDef],
  outcomes: {
    left: {
      label: 'В начало',
      description: 'Человек ушёл к началу.',
      exits: [
        MyReportsScreenDef.exits.left,
        NewReportScreenDef.exits.left,
        ReportScreenDef.exits.left,
      ],
      after: 'home',
    },
  },
});

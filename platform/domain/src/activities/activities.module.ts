import { ModuleDef } from 'dmg-core';
import { ExternalPolisModuleDef, PolisModuleDef } from '../polis/contract';
import {
  ExternalProjectsModuleDef,
  ProjectsModuleDef,
} from '../projects/contract';
import { ActivityArDef } from './activity/activity.ar';
import {
  CloseActivityUcDef,
  ExternalCloseActivityUcDef,
} from './activity/uc/close-activity.uc';
import {
  CountActivitiesUcDef,
  ExternalCountActivitiesUcDef,
} from './activity/uc/count-activities.uc';
import {
  EditActivityUcDef,
  ExternalEditActivityUcDef,
} from './activity/uc/edit-activity.uc';
import {
  ExternalGetActivityUcDef,
  GetActivityUcDef,
} from './activity/uc/get-activity.uc';
import {
  ExternalInviteToActivityUcDef,
  InviteToActivityUcDef,
} from './activity/uc/invite-to-activity.uc';
import {
  ExternalListActivitiesUcDef,
  ListActivitiesUcDef,
} from './activity/uc/list-activities.uc';
import {
  ExternalMarkActivityUcDef,
  MarkActivityUcDef,
} from './activity/uc/mark-activity.uc';
import {
  ExternalOpenActivityUcDef,
  OpenActivityUcDef,
} from './activity/uc/open-activity.uc';
import {
  ExternalSayAbsentUcDef,
  SayAbsentUcDef,
} from './activity/uc/say-absent.uc';
// gen:defs:imports

export const ActivitiesModuleDef = ModuleDef.define({
  name: 'activities',
  label: 'Мероприятия',
  description:
    'Занятие, смена, проверка работы — всё, куда позвали людей: кого и в какой роли, кто взялся, сделал или отказался, чем кончилось. Приложение заводит мероприятие у проекта, цели или задачи, зовёт людей и отмечает, кто взялся, сделал, с каким ответом и кого просят снова; правит начатое и потом заканчивает. За кого «сделал» отметил другой, тот может сказать «меня не было». Прежние отметки видны всегда, а счёт по людям собирает polis. Задачи людям открывает само приложение, и кто из людей что вправе, решает оно: здесь проверяется только его подпись.',
  dependsOn: [
    PolisModuleDef,
    ProjectsModuleDef,
    // gen:defs:dependsOn
  ],
  aggregates: [
    ActivityArDef,
    // gen:defs:aggregates
  ],
  useCases: [
    OpenActivityUcDef,
    EditActivityUcDef,
    InviteToActivityUcDef,
    MarkActivityUcDef,
    CloseActivityUcDef,
    GetActivityUcDef,
    ListActivitiesUcDef,
    CountActivitiesUcDef,
    SayAbsentUcDef,
    // gen:defs:useCases
  ],
  reactions: [
    // gen:defs:reactions
  ],
  jobs: [
    // gen:defs:jobs
  ],
});

/** Договор модуля для других приложений: `dependsOn` — чьи отказы он называет. */
export const ExternalActivitiesModuleDef = ModuleDef.define({
  name: ActivitiesModuleDef.name,
  label: 'Мероприятия (open-polis)',
  description:
    'Позвать людей и записать, кто откликнулся: приложение, которое ведёт полис, заводит мероприятие у проекта, цели или задачи, зовёт людей, отмечает взявших и сделавших, правит начатое и заканчивает. Отмеченный другим может сказать «меня не было», а сколько каждого звали и сколько он сделал, считает countActivities. Все перемены — с подписью приложения, которое завело. Вестей нет: каждую перемену делаешь ты сам. Задачи людям открывай openAppTask, после мероприятия; миг для них бери из ответа. Прочесть может любой, и гость.',
  external: true,
  dependsOn: [ExternalPolisModuleDef, ExternalProjectsModuleDef],
  aggregates: [ActivityArDef],
  useCases: [
    ExternalOpenActivityUcDef,
    ExternalEditActivityUcDef,
    ExternalInviteToActivityUcDef,
    ExternalMarkActivityUcDef,
    ExternalCloseActivityUcDef,
    ExternalGetActivityUcDef,
    ExternalListActivitiesUcDef,
    ExternalCountActivitiesUcDef,
    ExternalSayAbsentUcDef,
  ],
  reactions: [],
  jobs: [],
});

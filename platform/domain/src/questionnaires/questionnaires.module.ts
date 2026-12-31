import { ModuleDef } from 'dmg-core';
import { ExternalPolisModuleDef, PolisModuleDef } from '../polis/contract';
import { ProjectsModuleDef } from '../projects/contract';
import { UserModuleDef } from '../user/contract';
import { AnswerArDef } from './answer/answer.ar';
import {
  EraseAnswerUcDef,
  ExternalEraseAnswerUcDef,
} from './answer/uc/erase-answer.uc';
import {
  ExternalGetMyAnswerUcDef,
  GetMyAnswerUcDef,
} from './answer/uc/get-my-answer.uc';
import {
  ExternalListPersonAnswersUcDef,
  ListPersonAnswersUcDef,
} from './answer/uc/list-person-answers.uc';
import {
  ExternalMarkPeopleUcDef,
  MarkPeopleUcDef,
} from './answer/uc/mark-people.uc';
import {
  ExternalReviseAnswerUcDef,
  ReviseAnswerUcDef,
} from './answer/uc/revise-answer.uc';
import {
  ExternalSaveAnswerUcDef,
  SaveAnswerUcDef,
} from './answer/uc/save-answer.uc';
import { CloseDueRoundsJobDef } from './round/job/close-due-rounds.job';
import { RoundArDef } from './round/round.ar';
import {
  CloseRoundUcDef,
  ExternalCloseRoundUcDef,
} from './round/uc/close-round.uc';
import {
  EraseOwnWordUcDef,
  ExternalEraseOwnWordUcDef,
} from './round/uc/erase-own-word.uc';
import {
  ExternalFinishAnswerUcDef,
  FinishAnswerUcDef,
} from './round/uc/finish-answer.uc';
import { ExternalGetRoundUcDef, GetRoundUcDef } from './round/uc/get-round.uc';
import {
  ExternalListRoundProgressUcDef,
  ListRoundProgressUcDef,
} from './round/uc/list-round-progress.uc';
import {
  ExternalListRoundsUcDef,
  ListRoundsUcDef,
} from './round/uc/list-rounds.uc';
import {
  ExternalOpenRoundUcDef,
  OpenRoundUcDef,
} from './round/uc/open-round.uc';
import {
  ExternalSayOwnWordUcDef,
  SayOwnWordUcDef,
} from './round/uc/say-own-word.uc';
// gen:defs:imports

export const QuestionnairesModuleDef = ModuleDef.define({
  name: 'questionnaires',
  label: 'Анкеты',
  description:
    'Приложение спрашивает нескольких людей об одном поводе — круг — и сразу открывает каждому задачу. Человек отвечает по одному вопросу и нажимает «Готово». Круг кончается последним «Готово», по сроку или по просьбе приложения, и ему уходит весть. До конца круга слова видит только тот, кто их сказал, после — все; у круга с personal кому их показать, решает приложение. Дальше автор свои слова правит и стирает, а тот, о ком сказали, ставит рядом своё; прежнее видно всегда. Что ответ значит, решает приложение: здесь он прав и голосов не меняет.',
  dependsOn: [
    PolisModuleDef,
    ProjectsModuleDef,
    UserModuleDef,
    // gen:defs:dependsOn
  ],
  aggregates: [
    RoundArDef,
    AnswerArDef,
    // gen:defs:aggregates
  ],
  useCases: [
    OpenRoundUcDef,
    MarkPeopleUcDef,
    SaveAnswerUcDef,
    FinishAnswerUcDef,
    CloseRoundUcDef,
    ReviseAnswerUcDef,
    EraseAnswerUcDef,
    SayOwnWordUcDef,
    EraseOwnWordUcDef,
    GetMyAnswerUcDef,
    GetRoundUcDef,
    ListRoundProgressUcDef,
    ListRoundsUcDef,
    ListPersonAnswersUcDef,
    // gen:defs:useCases
  ],
  reactions: [
    // gen:defs:reactions
  ],
  jobs: [
    CloseDueRoundsJobDef,
    // gen:defs:jobs
  ],
});

/** Договор модуля для других приложений: `dependsOn` — чьи отказы он называет. */
export const ExternalQuestionnairesModuleDef = ModuleDef.define({
  name: QuestionnairesModuleDef.name,
  label: 'Анкеты (open-polis)',
  description:
    'Спросить нескольких людей об одном поводе: приложение, которое ведёт полис, открывает круг, люди отвечают из него же. Круг кончается последним «Готово», по сроку или по closeRound; тогда приходит весть. Задачи людям открывает и закрывает polis. До конца круга слова видит только сказавший, после — все; у круга с personal кому их показать, решаешь ты. Дальше автор свои слова правит, reviseAnswer, или стирает, eraseAnswer, а тот, о ком сказали, ставит рядом своё, sayOwnWord; прежнее видно всегда.',
  external: true,
  dependsOn: [ExternalPolisModuleDef],
  aggregates: [RoundArDef, AnswerArDef],
  useCases: [
    ExternalOpenRoundUcDef,
    ExternalMarkPeopleUcDef,
    ExternalSaveAnswerUcDef,
    ExternalFinishAnswerUcDef,
    ExternalCloseRoundUcDef,
    ExternalReviseAnswerUcDef,
    ExternalEraseAnswerUcDef,
    ExternalSayOwnWordUcDef,
    ExternalEraseOwnWordUcDef,
    ExternalGetMyAnswerUcDef,
    ExternalGetRoundUcDef,
    ExternalListRoundProgressUcDef,
    ExternalListRoundsUcDef,
    ExternalListPersonAnswersUcDef,
  ],
  reactions: [],
  jobs: [],
});

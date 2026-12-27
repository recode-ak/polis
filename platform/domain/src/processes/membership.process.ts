import { ProcessDef } from 'dmg-core';
import {
  AcceptMemberUcDef,
  ExcludeMemberUcDef,
  GrantVoiceUcDef,
  LeavePolisUcDef,
  RevokeVoiceUcDef,
} from '../polis/contract';

/**
 * Путь приглашённого. Вне процесса — регистрация (она начинает компанию),
 * имя, описание, путь к голосу, организаторы и смена руководителя, исправление
 * основания, участники, набор и чтения: членства они не двигают.
 */
export const MembershipProcessDef = ProcessDef.define({
  name: 'membership',
  label: 'Членство',
  description:
    'От приглашения до ухода. Ушедшего можно принять снова: путь начинается сначала, прежние записи остаются.',
  actors: { organizer: 'Организатор', member: 'Член компании' },
  outcomes: {
    notJoined: 'Не пришёл',
    excluded: 'Исключён',
    left: 'Вышел',
  },
  stages: {
    invited: {
      label: 'Зовут в компанию',
      description:
        'Договариваются вне программы; согласие организатор записывает приёмом.',
      who: ['organizer'],
      operations: [AcceptMemberUcDef],
      next: [
        { when: 'принят без голоса', to: 'withoutVoice' },
        { when: 'принят сразу с голосом', to: 'withVoice' },
        { when: 'отказался', outcome: 'notJoined' },
      ],
    },
    withoutVoice: {
      label: 'Член без голоса',
      description: 'Идёт к голосу тем путём, который записала компания.',
      who: ['organizer', 'member'],
      operations: [GrantVoiceUcDef, ExcludeMemberUcDef, LeavePolisUcDef],
      next: [
        { when: 'дан голос', to: 'withVoice' },
        { when: 'организатор исключил', outcome: 'excluded' },
        { when: 'решил уйти', outcome: 'left' },
      ],
    },
    withVoice: {
      label: 'Член с голосом',
      description: 'Решает наравне с остальными, у кого есть голос.',
      who: ['organizer', 'member'],
      operations: [RevokeVoiceUcDef, ExcludeMemberUcDef, LeavePolisUcDef],
      next: [
        { when: 'голос снят', to: 'withoutVoice' },
        { when: 'организатор исключил', outcome: 'excluded' },
        { when: 'решил уйти', outcome: 'left' },
      ],
    },
  },
});

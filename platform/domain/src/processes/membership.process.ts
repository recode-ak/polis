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
 * имя, описание, путь к голосу, исправление основания и чтения: членства они
 * не двигают.
 */
export const MembershipProcessDef = ProcessDef.define({
  name: 'membership',
  label: 'Членство',
  description:
    'От приглашения до ухода. Ушедшего можно принять снова: путь начинается сначала, прежние записи остаются.',
  actors: { leader: 'Руководитель', member: 'Член компании' },
  outcomes: {
    notJoined: 'Не пришёл',
    excluded: 'Исключён',
    left: 'Вышел',
  },
  stages: {
    invited: {
      label: 'Зовут в компанию',
      description:
        'Договариваются вне программы; согласие руководитель записывает приёмом.',
      who: ['leader'],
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
      who: ['leader', 'member'],
      operations: [GrantVoiceUcDef, ExcludeMemberUcDef, LeavePolisUcDef],
      next: [
        { when: 'дан голос', to: 'withVoice' },
        { when: 'руководитель исключил', outcome: 'excluded' },
        { when: 'решил уйти', outcome: 'left' },
      ],
    },
    withVoice: {
      label: 'Член с голосом',
      description: 'Решает наравне с остальными, у кого есть голос.',
      who: ['leader', 'member'],
      operations: [RevokeVoiceUcDef, ExcludeMemberUcDef, LeavePolisUcDef],
      next: [
        { when: 'голос снят', to: 'withoutVoice' },
        { when: 'руководитель исключил', outcome: 'excluded' },
        { when: 'решил уйти', outcome: 'left' },
      ],
    },
  },
});

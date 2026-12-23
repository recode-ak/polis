import { EventDef, F } from 'dmg-core';
import * as v from 'valibot';

/** О ком событие и в какой компании. */
const MemberRef = {
  polisId: F.uuid('компании'),
  personId: F.uuid('человека'),
};

export const PolisEvents = EventDef.define('polis.polis', {
  registered: {
    label: 'Компания зарегистрирована',
    description:
      'Появилась компания; кто зарегистрировал — её руководитель и первый член с голосом.',
    payload: v.object({
      polisId: F.uuid('компании'),
      leaderId: F.uuid('руководителя'),
    }),
  },
  memberAccepted: {
    label: 'Человек принят',
    description:
      'В компании новый член. Принят сразу с голосом — отдельного события о голосе нет.',
    payload: v.object({ ...MemberRef, voice: F.boolean('Сразу с голосом') }),
  },
  voiceGranted: {
    label: 'Голос дан',
    description: 'У члена компании появился голос.',
    payload: v.object(MemberRef),
  },
  voiceRevoked: {
    label: 'Голос снят',
    description: 'Член компании остался без голоса, но остался членом.',
    payload: v.object(MemberRef),
  },
  memberExcluded: {
    label: 'Человек исключён',
    description:
      'Руководитель исключил члена. Был голос — его тоже больше нет, отдельного события нет.',
    payload: v.object(MemberRef),
  },
  memberLeft: {
    label: 'Человек вышел',
    description:
      'Член вышел сам. Был голос — его тоже больше нет, отдельного события нет.',
    payload: v.object(MemberRef),
  },
});

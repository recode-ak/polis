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
      'Появилась компания; кто зарегистрировал — её руководитель, первый организатор и первый член с голосом.',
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
      'Организатор исключил члена. Был голос или место среди организаторов — их тоже больше нет, отдельных событий нет.',
    payload: v.object(MemberRef),
  },
  memberLeft: {
    label: 'Человек вышел',
    description:
      'Член вышел сам. Был голос или место среди организаторов — их тоже больше нет, отдельных событий нет.',
    payload: v.object(MemberRef),
  },
  organizerAdded: {
    label: 'Взят в организаторы',
    description:
      'Член компании стал организатором: ведёт её наравне с руководителем.',
    payload: v.object(MemberRef),
  },
  organizerRemoved: {
    label: 'Выведен из организаторов',
    description:
      'Человек больше не организатор, но остался членом. Вышел или исключён — этого события нет.',
    payload: v.object(MemberRef),
  },
  leaderChanged: {
    label: 'Сменён руководитель',
    description:
      'Компанией руководит другой организатор; прежний остался в организаторах.',
    payload: v.object({
      polisId: F.uuid('компании'),
      leaderId: F.uuid('нового руководителя'),
      previousLeaderId: F.uuid('прежнего руководителя'),
    }),
  },
});

import { EventDef, F } from 'dmg-core';
import * as v from 'valibot';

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
});

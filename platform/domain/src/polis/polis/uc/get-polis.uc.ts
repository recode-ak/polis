import { actionInput, HappenedField, PersonVo } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import {
  EnrollmentOpen,
  OwnerAppText,
  PolisClosed,
  PolisFields,
  PolisKindText,
  PolisState,
} from '../polis.state';

const nested = v.pipe(
  v.optional(F.boolean('Показать и людей вложенных компаний')),
  v.description(
    'Показать и людей вложенных компаний, и всё, что внутри них; нет — вложенная компания без людей и без своих вложенных',
  ),
);

/** Член полиса, о котором спросили, и член вложенного — одного вида. */
const Member = v.object({
  person: PersonVo,
  since: F.timestamp('вступления'),
  voice: F.boolean('Есть голос'),
  voiceSince: v.pipe(
    v.optional(F.timestamp('получения голоса')),
    v.description('С какого дня голос; нет — голоса нет'),
  ),
  organizerSince: v.pipe(
    v.optional(F.timestamp('вступления в организаторы')),
    v.description('С какого дня организатор; нет — не организатор'),
  ),
});

/** Вложенный полис в списке: люди — в `inside`. */
const Listed = v.object({
  polisId: PolisState.entries.uuid,
  name: PolisFields.name,
});

/** Открыто всем, и гостю. Полис называют идентификатором или именем. */
const GET_POLIS = {
  name: 'getPolis',
  label: 'Полис',
  description:
    'Компания, проект-полис или подразделение сейчас: вид, внутри кого стоит, руководитель, приложение-хозяин, описание и путь к голосу с днём, с которого действуют, члены и день, с которого у них голос и с которого они организаторы, открыт ли набор, закрыт ли полис. Участников здесь нет: их называет getParticipants. Организаторы ведут полис наравне с руководителем, он среди них всегда. Описания или пути нет в ответе — полис их не записал. В `inside` — полисы внутри с их руководителем и людьми, среди своих членов тех людей нет; вложенная компания — без людей, пока не спросили `nested`. В `departments` и `companies` — подразделения и компании, что стоят прямо здесь, id и имя: у подразделения нет поля `companies`, у проекта — обоих. По имени, и по прежнему, находится только компания, что стоит сама; полис внутри — по идентификатору.',
  type: 'query',
  aggregate: PolisArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  input: v.union(
    [
      actionInput({ polisId: PolisState.entries.uuid, nested }),
      actionInput({ name: PolisFields.name, nested }),
    ],
    'Нужно одно из двух: идентификатор компании или имя',
  ),
  output: v.object({
    polisId: PolisState.entries.uuid,
    name: PolisFields.name,
    kind: PolisKindText,
    parent: v.pipe(
      v.optional(Listed),
      v.description('Внутри кого стоит, под нынешним именем; нет — стоит сам'),
    ),
    description: v.pipe(
      v.optional(
        v.object({
          text: PolisFields.description,
          since: F.timestamp('начала действия'),
        }),
      ),
      v.description('Описание полиса; нет — не записано'),
    ),
    ownerApp: OwnerAppText,
    enrollmentOpen: EnrollmentOpen,
    closed: PolisClosed,
    since: F.timestamp('регистрации'),
    happened: HappenedField,
    leader: PersonVo,
    voicePath: v.pipe(
      v.optional(
        v.object({
          text: PolisFields.voicePath,
          since: F.timestamp('начала действия'),
        }),
      ),
      v.description('Как здесь получают голос; нет — не записано'),
    ),
    members: v.pipe(
      v.array(Member),
      v.description('Свои члены полиса, без людей вложенных'),
    ),
    departments: v.pipe(
      v.optional(v.array(Listed)),
      v.description(
        'Подразделения прямо в этом полисе, по дню заведения; поля нет — это проект, внутри него их не бывает',
      ),
    ),
    companies: v.pipe(
      v.optional(v.array(Listed)),
      v.description(
        'Компании прямо в этом полисе, по дню заведения, видны и без `nested`; поля нет — это подразделение или проект, внутри них компаний не бывает',
      ),
    ),
    inside: v.pipe(
      v.array(
        v.object({
          polisId: PolisState.entries.uuid,
          name: PolisFields.name,
          kind: PolisKindText,
          parentId: F.uuid('полиса, внутри которого стоит'),
          ownerApp: OwnerAppText,
          closed: PolisClosed,
          leader: v.pipe(
            v.optional(PersonVo),
            v.description('Его руководитель; нет — тогда же, когда нет членов'),
          ),
          members: v.pipe(
            v.optional(v.array(Member)),
            v.description(
              'Его члены; поля нет — это компания, а людей вложенных компаний не спрашивали',
            ),
          ),
        }),
      ),
      v.description('Полисы внутри на любой глубине: родитель раньше своих'),
    ),
  }),
  errors: [PolisErrors.NOT_FOUND],
} as const;

export const GetPolisUcDef = UseCaseDef.define({
  ...GET_POLIS,
  calls: [GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: о людях он не знает. */
export const ExternalGetPolisUcDef = UseCaseDef.define(GET_POLIS);

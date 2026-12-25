import { EventDef, F } from 'dmg-core';
import * as v from 'valibot';
import { PolisFields, PolisRecords } from './polis.state';

/** Вид записи — в имени события; прежних слов у новой записи ещё нет. */
const NOT_SAID = ['kind', 'previousBasis'] as const;

/** Что было до перемены. */
const was = <E extends v.ObjectEntries>(entries: E) =>
  v.pipe(v.object(entries), v.description('Что было до этой записи'));

/** Каждая запись истории — событие с её содержанием; имя — вид записи. */
export const PolisEvents = EventDef.define('polis.polis', {
  registered: {
    label: 'Компания зарегистрирована',
    description:
      'Появилась компания; кто зарегистрировал — её руководитель, первый организатор и первый член с голосом.',
    payload: v.object({
      ...v.omit(PolisRecords.registered, ['kind']).entries,
      personId: F.uuid('зарегистрировавшего, он же автор'),
    }),
  },
  described: {
    label: 'Описание записано',
    description: 'У компании новое описание — целиком, а не правкой прежнего.',
    payload: v.object({
      ...v.omit(PolisRecords.described, ['kind', 'text']).entries,
      description: PolisFields.description,
      was: was({
        description: v.pipe(
          v.nullable(PolisFields.description),
          v.description('Прежнее описание; null — не было'),
        ),
      }),
    }),
  },
  voicePath: {
    label: 'Путь к голосу записан',
    description: 'Компания по-новому сказала, как в ней получают голос.',
    payload: v.object({
      ...v.omit(PolisRecords.voicePath, ['kind', 'text']).entries,
      voicePath: PolisFields.voicePath,
      was: was({
        voicePath: v.pipe(
          v.nullable(PolisFields.voicePath),
          v.description('Прежний путь к голосу; null — не был записан'),
        ),
      }),
    }),
  },
  renamed: {
    label: 'Компания переименована',
    description: 'У компании новое имя; прежнее остаётся за ней.',
    payload: v.object({
      ...v.omit(PolisRecords.renamed, ['kind']).entries,
      was: was({
        name: v.pipe(PolisFields.name, v.description('Прежнее имя')),
      }),
    }),
  },
  accepted: {
    label: 'Человек принят',
    description:
      'В компании новый член. Принят сразу с голосом — отдельного события о голосе нет.',
    payload: v.omit(PolisRecords.accepted, NOT_SAID),
  },
  voiceGranted: {
    label: 'Голос дан',
    description: 'У члена компании появился голос.',
    payload: v.omit(PolisRecords.voiceGranted, NOT_SAID),
  },
  voiceRevoked: {
    label: 'Голос снят',
    description: 'Член компании остался без голоса, но остался членом.',
    payload: v.omit(PolisRecords.voiceRevoked, NOT_SAID),
  },
  excluded: {
    label: 'Человек исключён',
    description:
      'Организатор исключил члена. Был голос или место среди организаторов — их тоже больше нет, отдельных событий нет.',
    payload: v.omit(PolisRecords.excluded, NOT_SAID),
  },
  left: {
    label: 'Человек вышел',
    description:
      'Член вышел сам. Был голос или место среди организаторов — их тоже больше нет, отдельных событий нет.',
    payload: v.object({
      ...v.omit(PolisRecords.left, NOT_SAID).entries,
      personId: F.uuid('вышедшего, он же автор'),
    }),
  },
  organizerAdded: {
    label: 'Взят в организаторы',
    description:
      'Член компании стал организатором: ведёт её наравне с руководителем.',
    payload: v.omit(PolisRecords.organizerAdded, NOT_SAID),
  },
  organizerRemoved: {
    label: 'Выведен из организаторов',
    description:
      'Человек больше не организатор, но остался членом. Вышел или исключён — этого события нет.',
    payload: v.omit(PolisRecords.organizerRemoved, NOT_SAID),
  },
  leaderChanged: {
    label: 'Сменён руководитель',
    description:
      'Компанией руководит другой организатор; прежний остался в организаторах.',
    payload: v.omit(PolisRecords.leaderChanged, NOT_SAID),
  },
});

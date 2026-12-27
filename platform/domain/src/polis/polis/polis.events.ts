import { HappenedField, RecordFields, TextFields } from '@polis/kernel';
import { EventDef, F } from 'dmg-core';
import * as v from 'valibot';
import { OwnerAppText, PolisFields, PolisKindText } from './polis.state';

/** Поля записи о человеке: кого касается и за что. */
const AboutPersonFields = {
  ...RecordFields,
  personId: PolisFields.personId,
  basis: PolisFields.basis,
};

/** Что было до перемены. */
const was = <E extends v.ObjectEntries>(entries: E) =>
  v.pipe(v.object(entries), v.description('Что было до этой записи'));

/** Каждая запись истории — событие с её содержанием; имя — вид записи. */
export const PolisEvents = EventDef.define('polis.polis', {
  registered: {
    label: 'Полис заведён',
    description:
      'Зарегистрирована компания или заведён полис внутри другого. Человек записи — первый руководитель, автор — кто завёл; других названных организаторов говорят следующие записи.',
    payload: v.object({
      ...RecordFields,
      name: PolisFields.name,
      personId: F.uuid('первого руководителя'),
      polisKind: v.pipe(
        v.optional(PolisKindText),
        v.description(
          'Вид полиса — company, project или department; нет — компания, что стоит сама',
        ),
      ),
      parent: v.pipe(
        v.optional(
          v.object({
            polisId: F.uuid('родителя'),
            name: v.pipe(
              PolisFields.name,
              v.description('Имя родителя на тот день'),
            ),
          }),
        ),
        v.description('Внутри кого заведён; нет — стоит сам'),
      ),
      basis: v.pipe(
        v.optional(PolisFields.basis),
        v.description(
          'Зачем заведён; нет — запись прежняя, причину не называли',
        ),
      ),
      ownerApp: OwnerAppText,
      happened: HappenedField,
    }),
  },
  described: {
    label: 'Описание записано',
    description: 'У компании новое описание — целиком, а не правкой прежнего.',
    payload: v.object({
      ...RecordFields,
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
      ...RecordFields,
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
      ...RecordFields,
      name: PolisFields.name,
      was: was({
        name: v.pipe(PolisFields.name, v.description('Прежнее имя')),
      }),
    }),
  },
  accepted: {
    label: 'Человек принят',
    description:
      'В компании новый член. Принят сразу с голосом — отдельного события о голосе нет.',
    payload: v.object({
      ...AboutPersonFields,
      voice: PolisFields.voice,
    }),
  },
  voiceGranted: {
    label: 'Голос дан',
    description: 'У члена компании появился голос.',
    payload: v.object(AboutPersonFields),
  },
  voiceRevoked: {
    label: 'Голос снят',
    description: 'Член компании остался без голоса, но остался членом.',
    payload: v.object(AboutPersonFields),
  },
  excluded: {
    label: 'Человек исключён',
    description:
      'Организатор исключил члена. Был голос или место среди организаторов — их тоже больше нет, отдельных событий нет.',
    payload: v.object(AboutPersonFields),
  },
  left: {
    label: 'Человек вышел',
    description:
      'Член вышел сам. Был голос или место среди организаторов — их тоже больше нет, отдельных событий нет.',
    payload: v.object({
      ...RecordFields,
      basis: v.optional(PolisFields.basis),
      personId: F.uuid('вышедшего, он же автор'),
    }),
  },
  organizerAdded: {
    label: 'Взят в организаторы',
    description:
      'Член компании стал организатором: ведёт её наравне с руководителем.',
    payload: v.object(AboutPersonFields),
  },
  entered: {
    label: 'Вошёл организатор родителя',
    description:
      'Организатор полиса уровнем выше сам вошёл сюда: теперь он член с голосом и организатор; был участником — период закончен. Отдельных событий о приёме, голосе и месте среди организаторов нет.',
    payload: v.object({
      ...RecordFields,
      personId: F.uuid('вошедшего, он же автор'),
      basis: PolisFields.basis,
      from: v.pipe(
        v.object({
          polisId: F.uuid('родителя'),
          name: v.pipe(
            PolisFields.name,
            v.description('Имя родителя на тот день'),
          ),
        }),
        v.description('Из какого родителя вошёл: он там организатор'),
      ),
    }),
  },
  organizerRemoved: {
    label: 'Выведен из организаторов',
    description:
      'Человек больше не организатор, но остался членом. Вышел или исключён — этого события нет.',
    payload: v.object(AboutPersonFields),
  },
  leaderChanged: {
    label: 'Сменён руководитель',
    description:
      'Компанией руководит другой организатор; прежний остался в организаторах.',
    payload: v.object({
      ...RecordFields,
      personId: F.uuid('нового руководителя'),
      previousLeaderId: F.uuid('прежнего руководителя'),
      basis: PolisFields.leaderBasis,
    }),
  },
  ownerAppSet: {
    label: 'Назван хозяин',
    description:
      'Полис ведёт это приложение: его назвали впервые или вместо прежнего. Прав хозяин не даёт.',
    payload: v.object({
      ...RecordFields,
      ownerApp: v.pipe(
        PolisFields.ownerApp,
        v.description('Приложение, которое теперь ведёт полис'),
      ),
      basis: PolisFields.basis,
      was: was({
        ownerApp: v.pipe(
          v.nullable(PolisFields.ownerApp),
          v.description('Прежний хозяин; null — не был назван'),
        ),
      }),
    }),
  },
  enrollmentOpened: {
    label: 'Набор открыт',
    description: 'В участники вступают сами, пока набор не закроют.',
    payload: v.object(RecordFields),
  },
  enrollmentClosed: {
    label: 'Набор закрыт',
    description:
      'Сами больше не вступают, добавляет организатор или приложение-хозяин. Нынешние участники остались.',
    payload: v.object(RecordFields),
  },
  participantJoined: {
    label: 'Вступил в участники',
    description:
      'Человек сам стал участником: набор был открыт. Вернувшийся начинает новый период.',
    payload: v.object({
      ...RecordFields,
      personId: F.uuid('вступившего, он же автор'),
      periodId: PolisFields.periodId,
      happened: HappenedField,
    }),
  },
  participantAdded: {
    label: 'Добавлен в участники',
    description:
      'Организатор сделал человека участником. Вернувшийся начинает новый период.',
    payload: v.object({
      ...RecordFields,
      personId: PolisFields.personId,
      periodId: PolisFields.periodId,
      basis: v.optional(PolisFields.basis),
      happened: HappenedField,
    }),
  },
  participantLeft: {
    label: 'Ушёл из участников',
    description: 'Участник ушёл сам: период закончен.',
    payload: v.object({
      ...RecordFields,
      personId: F.uuid('ушедшего, он же автор'),
      periodId: PolisFields.periodId,
      basis: v.optional(PolisFields.basis),
      happened: HappenedField,
    }),
  },
  participationEnded: {
    label: 'Участие прекращено',
    description:
      'Организатор закончил период участника. Приняли в члены — этого события нет: период закончил приём.',
    payload: v.object({
      ...RecordFields,
      personId: PolisFields.personId,
      periodId: PolisFields.periodId,
      basis: v.pipe(
        v.optional(PolisFields.basis),
        v.description('Причина; нет — период перенесли из прошлого без неё'),
      ),
      happened: HappenedField,
    }),
  },
  outcomeSet: {
    label: 'Итог назван',
    description:
      'Чем участие кончилось — словами приложения; назвали впервые или вместо прежнего. Периода итог не заканчивает.',
    payload: v.object({
      ...RecordFields,
      personId: PolisFields.personId,
      outcome: PolisFields.outcome,
      basis: v.optional(PolisFields.basis),
      happened: HappenedField,
      was: was({
        outcome: v.pipe(
          v.nullable(PolisFields.outcome),
          v.description('Прежний итог; null — не был назван'),
        ),
      }),
    }),
  },
  kindChanged: {
    label: 'Сменился вид',
    description:
      'Полис стал другого вида: проект — подразделением или компанией, подразделение — проектом или компанией. Люди, голоса, хозяин и всё, что внутри, как были. Был проектом — с этим днём закрыто и дело, чей это полис; стал проектом — дело заведено, под своим id. Автор — кто перевёл.',
    payload: v.object({
      ...RecordFields,
      polisKind: v.pipe(
        PolisKindText,
        v.description('Новый вид — department, company или project'),
      ),
      basis: PolisFields.basis,
      was: was({
        polisKind: v.pipe(
          PolisKindText,
          v.description('Прежний вид — project или department'),
        ),
      }),
    }),
  },
  closed: {
    label: 'Полис закрыт',
    description:
      'Закрылся проект, чей это полис, — закрыт и полис, вместе с набором. Люди остались в нём как были; кого взял родитель, говорят записи `moved` у родителя.',
    payload: v.object({
      ...RecordFields,
      basis: PolisFields.basis,
      happened: HappenedField,
    }),
  },
  moved: {
    label: 'Перешёл из закрытого полиса',
    description:
      'Полис внутри закрылся, и его человек теперь член здесь; был членом без голоса — получил голос, был участником — период закончен. Кому не прибавилось, о том записи нет.',
    payload: v.object({
      ...AboutPersonFields,
      voice: F.boolean('Теперь с голосом'),
      from: v.pipe(
        v.object({
          polisId: F.uuid('закрытого полиса'),
          name: v.pipe(PolisFields.name, v.description('Его имя на тот день')),
        }),
        v.description('Из какого полиса перешёл'),
      ),
    }),
  },
  wordsCorrected: {
    label: 'Слова исправлены',
    description: 'Автор записи исправил её основание; сама запись не меняется.',
    payload: v.object({
      ...RecordFields,
      record: F.int('Номер записи, чьи слова исправлены'),
      field: v.pipe(
        v.literal('basis'),
        v.description('Какие слова: основание'),
      ),
      text: TextFields.block('Новые слова'),
      was: was({ text: TextFields.block('Слова до этого исправления') }),
    }),
  },
});

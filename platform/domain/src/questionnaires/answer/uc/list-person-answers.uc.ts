import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PageFields, pageVo } from '../../page';
import { idsOf, namedUpTo } from '../../round/round.filter';
import { OwnWordVo, RoundFields } from '../../round/round.state';
import { AnswerArDef } from '../answer.ar';
import { AnswerFields } from '../answer.state';
import { ToldVo } from '../told-about';

const speaker = RoundFields.asked.personId;

/** Открыто всем, и гостю: ответ от читателя не зависит. */
const LIST_PERSON_ANSWERS = {
  name: 'listPersonAnswers',
  label: 'Сказанное о людях',
  description:
    'Что сказали об этих людях и что они сказали о себе — по всем закрытым кругам. Одна запись — один ответ об одном человеке: кто сказал, кем человек ему приходится, вопросы с ответами и сколько людей спросили о нём в том круге. as нет — сказал о себе. Правил после «Готово» — рядом с ответом прежнее, previous, и день, revisedAt; at у сказанного — с какого дня оно, нет — с finishedAt; вопрос, ответ на который сняли, остаётся с одним previous. Стёр — запись остаётся и входит в total: said пуст, день — erasedAt, а стёртые слова отдаёт getRound. ownWord — что о круге сказал сам человек, о ком запись. Не сказано ничего — записи нет: кого спросили зря, видно в listRounds. Повод круга и refs — в каждой записи; ответов о самом поводе, из частей с about: occasion, здесь нет, они в getRound. Пока круг открыт, его ответов здесь нет ни для кого; черновика не закончившего нет никогда. asCodes отбирает по тому, кем человек приходится, и сказанного о себе не возвращает. Порядок — новые сверху, по концу круга, внутри круга — как спросило приложение. Отвечает всем одинаково, и гостю. Персональное — тоже здесь, с personal: в общую ленту его не выводи.',
  type: 'query',
  aggregate: AnswerArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  input: actionInput({
    personIds: v.pipe(
      namedUpTo(F.uuid('человека')),
      v.description('О ком, до 100'),
    ),
    polisIds: v.pipe(
      idsOf('полиса'),
      v.description('В каких полисах, до 100; нет — во всех'),
    ),
    asCodes: v.pipe(
      v.optional(namedUpTo(F.string('Код метки'))),
      v.description(
        'Кем приходится отвечавшему: коды меток, до 100; нет — кем угодно, и о себе',
      ),
    ),
    ...PageFields,
  }),
  output: pageVo(
    v.object({
      roundId: RoundFields.roundId,
      askedId: RoundFields.asked.askedId,
      polisId: RoundFields.polisId,
      occasion: RoundFields.occasion,
      refs: RoundFields.refs,
      personal: RoundFields.personal,
      personId: F.uuid('того, о ком сказано'),
      as: v.pipe(
        v.optional(RoundFields.people.item.entries.as),
        v.description('Кем приходится сказавшему; нет — сказал о себе'),
      ),
      self: v.pipe(
        v.optional(v.literal(true)),
        v.description('Сказал сам этот человек; нет — другой'),
      ),
      author: v.pipe(
        F.sensitive(
          v.object({
            personId: v.pipe(
              v.optional(speaker),
              v.description('Кто сказал; нет — в сервисе людей его не нашли'),
            ),
            name: v.pipe(
              v.optional(F.string('Имя')),
              v.description('Имя, как назвал записавший; нет — отвечал сам'),
            ),
          }),
        ),
        v.description('Чьи это слова'),
      ),
      recordedBy: v.pipe(
        v.optional(F.uuid('записавшего')),
        v.description('Кто записал чужие слова; нет — отвечал сам'),
      ),
      said: v.pipe(
        F.sensitive(v.array(ToldVo)),
        v.description('Вопросы и ответы, в порядке вопросов'),
      ),
      finishedAt: F.timestamp('«Готово»'),
      revisedAt: AnswerFields.revisedAt,
      erasedAt: AnswerFields.erasedAt,
      ownWord: v.pipe(
        F.sensitive(v.optional(v.omit(OwnWordVo, ['personId']))),
        v.description('Что сказал о круге сам этот человек; нет — ничего'),
      ),
      asked: F.int(
        'Сколько людей в этом круге спросили о нём; о себе — не в счёт',
      ),
      answered: F.int(
        'Сколько из них о нём сказало к «Готово»; правка и стирание счёта не меняют',
      ),
      closedAt: RoundFields.closedAt,
      imported: RoundFields.imported,
    }),
    'Сказанное, новое сверху',
  ),
  errors: [],
} as const;

export const ListPersonAnswersUcDef = UseCaseDef.define(LIST_PERSON_ANSWERS);

/** Та же операция в договоре для других приложений. */
export const ExternalListPersonAnswersUcDef =
  UseCaseDef.define(LIST_PERSON_ANSWERS);

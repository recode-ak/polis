import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PageFields, pageVo } from '../../page';
import { RoundArDef } from '../round.ar';
import { idsOf, namedUpTo } from '../round.filter';
import { RoundFields } from '../round.state';

/** Открыто всем, и гостю: ответ от читателя не зависит. */
const LIST_ROUNDS = {
  name: 'listRounds',
  label: 'Круги',
  description:
    'Круги по отбору, без вопросов и без слов: где, о чём, открыт ли, сколько людей спросили и сколько сказало хоть что-то. У закрытого — ещё о каждом, о ком спрашивали: сколько спросили и сколько ответило, и ноль тоже; у открытого этого нет. Назван askedPersonId — в строке его строки, mine: каждая со своим askedId и днём «Готово», и в открытом круге. Условия действуют вместе, внутри списка годится любое; пустой список не подходит никому, поля нет — не отбираем. Порядок — новые сверху: закрытые по концу, открытые по открытию. Весть о конце не пришла — спроси app и closedAfter, с запасом в несколько минут. Отвечает всем одинаково, и гостю.',
  type: 'query',
  aggregate: RoundArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  input: actionInput({
    app: v.pipe(
      v.optional(RoundFields.app),
      v.description('Чьи круги: имя приложения; нет — всех'),
    ),
    polisIds: v.pipe(
      idsOf('полиса'),
      v.description('В каких полисах, до 100; нет — во всех'),
    ),
    aboutIds: v.pipe(
      idsOf('человека'),
      v.description(
        'О ком спрашивали, до 100; находит только закрытые круги: пока круг открыт, о ком он, не видно. Нет — о ком угодно',
      ),
    ),
    askedPersonId: v.pipe(
      v.optional(F.uuid('спрошенного')),
      v.description(
        'Кого спросили: кто отвечает, а в «со слов» — кто записывает; нет — кого угодно',
      ),
    ),
    kind: v.pipe(
      v.optional(F.string('Вид повода')),
      v.description('Вид повода; нет — любой'),
    ),
    keys: v.pipe(
      v.optional(namedUpTo(F.string('Ключ повода'))),
      v.description('Ключи повода, до 100; нет — любые'),
    ),
    open: v.pipe(
      v.optional(F.boolean('Открыт ли')),
      v.description('true — открытые, false — закрытые; нет — и те и другие'),
    ),
    closedAfter: v.pipe(
      v.optional(F.timestamp('конца')),
      v.description('Кончились позже этого мига; нет — не отбираем'),
    ),
    ...PageFields,
  }),
  output: pageVo(
    v.object({
      roundId: RoundFields.roundId,
      app: RoundFields.app,
      polisId: RoundFields.polisId,
      occasion: RoundFields.occasion,
      refs: RoundFields.refs,
      personal: RoundFields.personal,
      openedAt: RoundFields.openedAt,
      expiresAt: RoundFields.expiresAt,
      closed: RoundFields.closed,
      asked: F.int('Сколько людей спросили'),
      answered: F.int(
        'Сколько из них сказало хоть что-то к «Готово»; правка и стирание счёта не меняют',
      ),
      about: v.pipe(
        v.optional(
          v.array(
            v.object({
              personId: F.uuid('того, о ком спрашивали'),
              asked: F.int('Сколько людей спросили о нём'),
              answered: F.int(
                'Сколько из них о нём сказало к «Готово»; правка и стирание счёта не меняют',
              ),
            }),
          ),
        ),
        v.description('О каждом, о ком спрашивали; нет — круг открыт'),
      ),
      mine: v.pipe(
        v.optional(
          v.array(
            v.object({
              askedId: RoundFields.asked.askedId,
              finishedAt: v.pipe(
                v.optional(F.timestamp('«Готово»')),
                v.description('Когда закончил; нет — не закончил'),
              ),
            }),
          ),
        ),
        v.description(
          'Строки askedPersonId в этом круге; нет — его не назвали',
        ),
      ),
    }),
    'Круги, новые сверху',
  ),
  errors: [],
} as const;

export const ListRoundsUcDef = UseCaseDef.define(LIST_ROUNDS);

/** Та же операция в договоре для других приложений. */
export const ExternalListRoundsUcDef = UseCaseDef.define(LIST_ROUNDS);

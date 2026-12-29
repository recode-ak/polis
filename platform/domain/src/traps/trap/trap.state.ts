import { CutVo, PersonVo } from '@polis/kernel';
import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';

/** Симптомов у ловушки. */
export const MAX_SYMPTOMS = 10;
/** Строка — заголовок, симптом, причина устаревания. */
const MAX_LINE = 500;
/** Причина и решение. */
const MAX_BLOCK = 4000;
/** Вывод упавшей команды. */
const MAX_OUTPUT = 20_000;

/** Цвет и курсор терминала: `ESC [ … буква`. */
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, 'g');
/** Управляющие знаки, кроме перевода строки. */
const CONTROL = /[^\P{Cc}\n]/gu;

/** Текст из терминала без его разметки: агент копирует вывод как есть. */
const plain = (text: string): string =>
  text
    .replace(ANSI, '')
    .replaceAll('\r\n', '\n')
    .replaceAll('\t', ' ')
    .replace(CONTROL, '')
    .trim();

/** Слова до очистки: в журнал операций не попадают. */
const said = (
  label: string,
  max: number,
  tidy: (text: string) => string = plain,
) =>
  F.secret(
    v.pipe(
      v.string('Нужен текст: пустое не подходит'),
      v.description(label),
      v.transform(tidy),
      v.check((text) => text !== '', 'Нужен текст: пустое не подходит'),
      v.check(
        (text) => text.length <= max,
        `Слишком длинно: можно до ${max} знаков`,
      ),
    ),
  );

/** Одной строкой: переводы строк и отступы схлопываются. */
const line = (label: string) =>
  said(label, MAX_LINE, (text) => plain(text).replace(/\s+/g, ' '));
const block = (label: string) => said(label, MAX_BLOCK);

/** Поля входа действий. */
export const TrapSaid = {
  title: line('Заголовок: что ломается, одной строкой, до 500 знаков'),
  symptoms: v.pipe(
    v.array(line('Дословный текст ошибки, одной строкой, до 500 знаков')),
    v.minLength(1, 'Нужен хотя бы один симптом: по нему ловушку найдут'),
    v.maxLength(MAX_SYMPTOMS, `Симптомов — до ${MAX_SYMPTOMS}`),
    v.description(
      'Симптомы: строки ошибки дословно, до 10; по ним ловушку и находят',
    ),
  ),
  cause: block('Причина, до 4000 знаков'),
  fix: block('Решение: что сделать, до 4000 знаков'),
  why: line('Почему ловушка больше не верна, одной строкой, до 500 знаков'),
  output: said(
    'Дословный текст ошибки или весь вывод команды, до 20 000 знаков',
    MAX_OUTPUT,
  ),
};

const no = v.pipe(
  v.string('Нужен номер ловушки, как K-20261229-7f3a'),
  v.regex(
    /^[A-Za-z0-9-]{1,100}$/,
    'Нужен номер ловушки, как K-20261229-7f3a: латинские буквы, цифры и «-»',
  ),
  v.description('Номер ловушки, как K-20261229-7f3a'),
);

/** Поля хранения и ответов; пределов нет: записанное читается всегда. */
export const TrapFields = {
  no,
  title: F.string('Заголовок: что ломается'),
  symptoms: v.pipe(
    v.array(v.string()),
    v.description('Симптомы: строки ошибки, как их записали'),
  ),
  cause: F.string('Причина'),
  fix: F.string('Решение: что сделать'),
};

/** Похожая или найденная: решение — сразу. */
export const FoundTrapVo = v.object({
  no: TrapFields.no,
  title: TrapFields.title,
  fix: TrapFields.fix,
});
export type FoundTrapVo = v.InferOutput<typeof FoundTrapVo>;

/** Что вырезано из сказанного. */
export const CutField = v.pipe(
  v.array(CutVo),
  v.description('Сколько и чего вырезано из слов; пусто — ничего не нашлось'),
);

const by = F.uuid('человека, чей агент записал');

/** Схема строгая: незнакомое поле останавливает чтение, а не стирается. */
export const TrapState = v.strictObject({
  ...BaseEntityFields,
  ...TrapFields,
  recorded: v.pipe(
    v.strictObject({ by, at: F.timestamp('когда записали') }),
    v.description('Кто и когда записал'),
  ),
  edited: v.pipe(
    v.optional(v.strictObject({ by, at: F.timestamp('последней правки') })),
    v.description('Кто и когда правил последним; нет — не правили'),
  ),
  outdated: v.pipe(
    v.optional(
      v.strictObject({
        why: F.string('Почему больше не верна'),
        by,
        at: F.timestamp('когда пометили'),
      }),
    ),
    v.description('Устарела; нет — действует'),
  ),
  opened: v.pipe(
    v.strictObject({
      count: F.int('Сколько раз открывали'),
      at: v.pipe(
        v.optional(F.timestamp('последнего открытия')),
        v.description('Когда открывали в последний раз; нет — ни разу'),
      ),
    }),
    v.description('Сколько раз и когда открывали'),
  ),
});
export type TrapState = v.InferOutput<typeof TrapState>;

/** Ловушка целиком — для ответа. */
export const TrapVo = v.object({
  ...TrapFields,
  recorded: v.pipe(
    v.object({ by: PersonVo, at: F.timestamp('когда записали') }),
    v.description('Чей агент записал и когда'),
  ),
  edited: v.pipe(
    v.optional(v.object({ by: PersonVo, at: F.timestamp('последней правки') })),
    v.description('Чей агент правил последним и когда; нет — не правили'),
  ),
  outdated: v.pipe(
    v.optional(
      v.object({
        why: F.string('Почему больше не верна'),
        by: PersonVo,
        at: F.timestamp('когда пометили'),
      }),
    ),
    v.description('Устарела: в поиске её нет; нет — действует'),
  ),
  opened: F.int('Сколько раз открывали, вместе с этим'),
});

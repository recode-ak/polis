import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';

/** Имя без каталога: каталог назван по пути проекта, и чужое имя осело бы. */
const name = (label: string) =>
  v.pipe(
    v.string('Нужен текст'),
    v.description(label),
    v.regex(
      /^[A-Za-z0-9._-]{1,200}$/,
      'Имя без каталога: латинские буквы, цифры, точка, «_» и «-», до 200 знаков',
    ),
  );

const agent = v.pipe(
  v.picklist(['claude-code'], 'Нужно одно из: claude-code'),
  v.description('Какой агент вёл сессию: claude-code — Claude Code'),
);

export type SessionAgent = v.InferOutput<typeof agent>;

const what = F.picklist(
  ['key', 'token', 'password'],
  'Что вырезано: закрытый ключ, токен или пароль известного вида',
);

export type CutKind = v.InferOutput<typeof what>;

/** Сколько и чего вырезано из слов. Пароль обычным словом не узнать. */
export const CutVo = v.strictObject({
  what,
  count: F.int('Сколько раз вырезано'),
});

export type CutVo = v.InferOutput<typeof CutVo>;

/** Слова уже очищены; в журнал операций не попадают и такими. */
const words = (label: string) =>
  F.secret(v.pipe(v.string(), v.description(label)));

const ReplyVo = v.strictObject({
  source: F.picklist(
    ['human', 'channel'],
    'Откуда реплика: с клавиатуры или через канал связи',
  ),
  text: words('Слова человека, очищенные'),
});

export type ReplyVo = v.InferOutput<typeof ReplyVo>;

/**
 * Ход: реплика и работа агента до следующей реплики или до паузы дольше 15
 * минут. После паузы — новый ход, без реплики: её время и слова уже в прежнем.
 */
export const TurnVo = v.strictObject({
  line: F.string('Номер строки файла, с которой ход начался'),
  projectId: F.uuid('проекта'),
  startedAt: F.timestamp('начала хода'),
  endedAt: F.timestamp('последней строки хода'),
  nextReplyAt: v.pipe(
    v.optional(F.timestamp('следующей реплики человека')),
    v.description(
      'Когда пришла следующая реплика; о каком она проекте, не сказано. Нет — за 15 минут не пришла',
    ),
  ),
  touched: F.boolean(
    'Трогал ли ход файлы или репозиторий проекта; нет — проект взят у прошлого хода или по каталогу запуска',
  ),
  reply: v.pipe(
    v.optional(ReplyVo),
    v.description('Реплика, с которой ход начался; нет — агент работал сам'),
  ),
  answers: v.pipe(
    v.array(words('Ответ агента, очищенный')),
    v.description('Что агент сказал за ход, по порядку'),
  ),
  cut: v.pipe(
    v.array(CutVo),
    v.description('Что вырезано из слов хода; пусто — ничего'),
  ),
});

export type TurnVo = v.InferOutput<typeof TurnVo>;

const FileVo = v.strictObject({
  file: name('Имя файла без каталога'),
  kept: F.int('Докуда файл записан, байт от начала'),
  seen: v.pipe(
    v.strictObject({
      to: F.int('Докуда файл приходил, байт от начала'),
      at: F.timestamp('последней прибавки'),
    }),
    v.description('Последняя прибавка файла: по ней видно, что сессия затихла'),
  ),
  projectId: v.pipe(
    v.optional(F.uuid('проекта')),
    v.description(
      'Проект последнего записанного хода: ход без файлов ляжет туда же. Нет — тот ход был вне проектов polis',
    ),
  ),
});

/**
 * Entity сессии. О работе вне проектов polis здесь только отметка файла: ни
 * слов, ни адреса, ни проекта.
 */
export const SessionState = v.strictObject({
  ...BaseEntityFields,
  personId: F.uuid('человека, чья это сессия'),
  agent,
  session: name('Имя сессии у агента'),
  files: v.pipe(
    v.array(FileVo),
    v.description('Файлы сессии и докуда каждый принят'),
  ),
  turns: v.pipe(
    v.array(TurnVo),
    v.description('Очищенные ходы проектов polis в порядке приёма'),
  ),
});

export type SessionState = v.InferOutput<typeof SessionState>;

const MAX_REPOS = 200;
const MAX_ADDRESS = 300;
const MAX_TEXT = 8 * 1024 * 1024;

/** Поля части файла — для контракта приёма. */
export const PartFields = {
  agent,
  session: SessionState.entries.session,
  file: FileVo.entries.file,
  head: F.secret(
    v.pipe(
      v.optional(v.pipe(v.string(), v.maxLength(MAX_TEXT))),
      v.description(
        'Первая строка файла. Claude Code она не нужна, можно не слать',
      ),
    ),
  ),
  from: v.pipe(
    v.number('Нужно целое число от нуля'),
    v.integer('Нужно целое число от нуля'),
    v.minValue(0, 'Нужно целое число от нуля'),
    v.description(
      'С какого байта файла начинается text: 0 у нового файла, дальше — next прошлого ответа',
    ),
  ),
  text: F.secret(
    v.pipe(
      v.string(),
      v.maxLength(MAX_TEXT),
      v.description(
        'Строки файла как есть, целые, до 8 МБ. Хвост без перевода строки не берётся: пришлите его, когда строка закончится',
      ),
    ),
  ),
  // Парами, а не объектом «путь → адрес», и без отказа лишнему полю: отказ
  // называет ключ, и чужой путь попал бы с ним в журнал.
  repos: F.secret(
    v.pipe(
      v.array(
        v.object({
          dir: v.pipe(
            v.string(),
            v.regex(/^\//),
            v.description('Полный путь каталога репозитория'),
          ),
          repo: v.pipe(
            v.string(),
            v.maxLength(MAX_ADDRESS),
            v.description(
              'Адрес origin, до 300 знаков; у репозитория без адреса — пустая строка: иначе работа в нём ляжет в проект прошлого хода',
            ),
          ),
        }),
      ),
      v.maxLength(MAX_REPOS),
      v.description(
        'Все репозитории машины, где человек работает, до 200. По ним видно, чья работа; адреса чужих не хранятся',
      ),
    ),
  ),
};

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
  v.picklist(['claude-code', 'pi'], 'Нужно одно из: claude-code, pi'),
  v.description('Какой агент вёл сессию: claude-code — Claude Code, pi — pi'),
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

const NoteVo = v.strictObject({
  projectId: F.uuid('проекта, который назван в записи'),
  explicit: v.pipe(
    v.optional(v.literal(true)),
    v.description('Проект назвал сам агент; нет — он взят по каталогу'),
  ),
  stage: v.pipe(
    v.optional(F.int('Номер стадии')),
    v.description('Стадия, которую назвал агент; нет — не назвал'),
  ),
  text: words('Что сделано, словами агента, очищенное'),
  blocker: v.pipe(
    v.optional(words('Что мешает, словами агента, очищенное')),
    v.description('Что мешает; нет — агент о помехе не сказал'),
  ),
  takenAt: F.timestamp('когда polis взял запись'),
});

/** Запись агента о сделанном: ею он сам кончает дело. */
export type NoteVo = v.InferOutput<typeof NoteVo>;

/**
 * Что агент записал о куске: записей одного проекта подряд бывает несколько, и
 * ни одна фраза не пропадает.
 */
const ChunkNoteVo = v.strictObject({
  texts: v.pipe(
    v.array(NoteVo.entries.text),
    v.description(
      'Что сделано, словами агента, по порядку; в споре верна поздняя. Пусто — автор запись скрыл',
    ),
  ),
  stage: v.pipe(
    NoteVo.entries.stage,
    v.description('Стадия, названная последней; нет — не называли'),
  ),
  blocker: v.pipe(
    NoteVo.entries.blocker,
    v.description(
      'Помеха из последней фразы; нет — о помехе не сказано или её больше нет',
    ),
  ),
});

export type ChunkNoteVo = v.InferOutput<typeof ChunkNoteVo>;

/**
 * Ход: реплика и работа агента до следующей реплики, до его записи о сделанном
 * или до паузы дольше 15 минут. После записи и паузы — новый ход, без реплики:
 * её время и слова уже в прежнем.
 */
export const TurnVo = v.strictObject({
  line: F.string('Номер строки файла, с которой ход начался'),
  projectId: v.pipe(
    F.uuid('проекта'),
    v.description(
      'Проект хода по каталогу; ход вне проектов polis, но с записью агента — проект записи',
    ),
  ),
  startedAt: F.timestamp('начала хода'),
  endedAt: F.timestamp('последней строки хода'),
  nextReplyAt: v.pipe(
    v.optional(F.timestamp('следующей реплики человека')),
    v.description(
      'Когда пришла следующая реплика; о каком она проекте, не сказано. Нет — за 15 минут не пришла',
    ),
  ),
  touched: F.boolean(
    'Трогал ли ход файлы проекта; нет — проект взят у прошлого хода или по каталогу запуска',
  ),
  elsewhere: v.pipe(
    v.optional(v.literal(true)),
    v.description(
      'Агент делал и то, чего по файлам проекта не видно: команда без каталога, сеть. Нет — не делал',
    ),
  ),
  reply: v.pipe(
    v.optional(ReplyVo),
    v.description('Реплика, с которой ход начался; нет — агент работал сам'),
  ),
  answers: v.pipe(
    v.array(words('Ответ агента, очищенный')),
    v.description('Что агент сказал за ход, по порядку'),
  ),
  note: v.pipe(
    v.optional(NoteVo),
    v.description(
      'Запись агента, которой ход кончился, пока она не вошла в кусок; нет — ход кончило другое',
    ),
  ),
  cut: v.pipe(
    v.array(CutVo),
    v.description('Что вырезано из слов хода; пусто — ничего'),
  ),
});

export type TurnVo = v.InferOutput<typeof TurnVo>;

/** Что сделано — словами модели. Читают все, поэтому сказано, чего ждать. */
export const WorkTextVo = v.strictObject({
  topic: words(
    'О чём работа: короткое имя дела, до 60 знаков. Называет модель',
  ),
  phrase: words(
    'Что изменилось, одной фразой простыми словами, до 200 знаков. Пересказ модели по словам сессии, никем не проверен',
  ),
  blocker: v.pipe(
    v.optional(words('Что мешает, до 200 знаков')),
    v.description(
      'Что мешает продолжать; только названное в сессии, до 200 знаков. Нет — о заторе не говорили',
    ),
  ),
  details: v.pipe(
    v.optional(words('Подробности, до 1000 знаков')),
    v.description(
      'Что искали, что отбросили и в чём была причина, до 1000 знаков. Нет — добавить к фразе нечего',
    ),
  ),
});

export type WorkTextVo = v.InferOutput<typeof WorkTextVo>;

/** Каким видят разобранный кусок и сессия, и «Труд». */
export const ParsedFields = {
  parsedAt: F.timestamp('разбора'),
  model: v.pipe(
    v.optional(F.string('Имя модели')),
    v.description('Какая модель разбирала; нет — разбирать было нечего'),
  ),
  text: v.pipe(
    v.optional(WorkTextVo),
    v.description(
      'Что сделано, словами модели. Нет — файлов проекта в этой работе не касались или автор её скрыл: известно только время',
    ),
  ),
};

/**
 * Кусок: ходы одной записи агента, а без неё — одного проекта с прошлого
 * разбора. Станет одной записью
 * «Труда» с тем же номером. Не разобран — ждёт модели, не записан — «Труда».
 */
const ChunkVo = v.strictObject({
  uuid: F.uuid('куска; у записи «Труда» он тот же'),
  projectId: F.uuid('проекта'),
  turns: v.pipe(
    v.array(F.string('Ключ хода')),
    v.description('Ключи ходов куска'),
  ),
  note: v.pipe(
    v.optional(ChunkNoteVo),
    v.description(
      'Запись агента об этой работе; нет — что сделано, скажет разговор',
    ),
  ),
  retry: v.pipe(
    v.optional(
      v.strictObject({
        tries: F.int('Сколько раз не вышло'),
        at: F.timestamp('следующей попытки'),
      }),
    ),
    v.description('Модель не разобрала: когда спросить снова'),
  ),
  parsed: v.pipe(
    v.optional(
      v.strictObject({
        at: ParsedFields.parsedAt,
        model: ParsedFields.model,
        text: ParsedFields.text,
      }),
    ),
    v.description('Итог разбора; нет — ещё ждёт'),
  ),
  recordedAt: v.pipe(
    v.optional(F.timestamp('записи в «Труд»')),
    v.description('Когда «Труд» подтвердил запись; нет — ещё не подтвердил'),
  ),
});

export type ChunkVo = v.InferOutput<typeof ChunkVo>;

const FileVo = v.strictObject({
  file: name('Имя файла без каталога'),
  kept: F.int('Докуда файл записан, байт от начала'),
  seen: v.pipe(
    v.strictObject({
      to: F.int('Докуда файл приходил, байт от начала'),
      at: F.timestamp('последней прибавки'),
    }),
    v.description(
      'Последняя прибавка файла, даже если её ход ещё не закончен: по ней видно, что сессия идёт или затихла. Пустая часть и повтор прежних строк её не меняют',
    ),
  ),
  projectId: v.pipe(
    v.optional(F.uuid('проекта')),
    v.description(
      'Проект последнего законченного хода, до первого — каталога запуска: ход без файлов ляжет туда же. Нет — это вне проектов polis или сессию только открыли',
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
  chunks: v.pipe(
    v.array(ChunkVo),
    v.description('Куски, на которые ходы поделены для разбора'),
  ),
  repliedElsewhere: v.pipe(
    v.optional(v.literal(true)),
    v.description(
      'Человек говорил в этой сессии и вне её ходов: о работе вне проектов polis или в разговоре, чьей копией она началась. Нет — не говорил',
    ),
  ),
});

export type SessionState = v.InferOutput<typeof SessionState>;

/** Поля хода и куска без слов сессии — для чтения «Трудом». */
export const WorkFields = {
  sessionId: F.uuid('сессии в «Артефактах»'),
  workId: ChunkVo.entries.uuid,
  personId: SessionState.entries.personId,
  projectId: ChunkVo.entries.projectId,
  agent,
  turns: v.pipe(
    v.array(
      v.strictObject({
        startedAt: TurnVo.entries.startedAt,
        endedAt: TurnVo.entries.endedAt,
        nextReplyAt: TurnVo.entries.nextReplyAt,
        reply: v.pipe(
          v.optional(ReplyVo.entries.source),
          v.description(
            'Откуда реплика, с которой ход начался: с клавиатуры или через канал связи; нет — агент работал сам',
          ),
        ),
        onlyReply: v.pipe(
          v.optional(v.literal(true)),
          v.description(
            'Эта реплика — единственная в сессии: так выглядит и окно, которое открыл агент, поэтому времени человека она не даёт. Нет — есть и другая',
          ),
        ),
      }),
    ),
    v.description('Ходы по времени начала; слов сессии здесь нет'),
  ),
  stage: v.pipe(
    v.optional(F.int('Номер стадии')),
    v.description(
      'Стадия, которую назвал агент; есть ли она в плане, не проверено. Нет — не назвал',
    ),
  ),
  ...ParsedFields,
  cut: v.pipe(
    v.array(CutVo),
    v.description(
      'Сколько и чего вырезано из слов этой работы до разбора; пусто — ничего не нашлось',
    ),
  ),
};

const MAX_DIRS = 200;
const MAX_NAME = 300;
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
        'Первая строка файла. У pi в ней каталог запуска — слать с каждой частью; Claude Code она не нужна, можно не слать',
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
  // Парами, а не объектом «путь → проект», и без отказа лишнему полю: отказ
  // называет ключ, и чужой путь попал бы с ним в журнал.
  projects: F.secret(
    v.pipe(
      v.array(
        v.object({
          dir: v.pipe(
            v.string(),
            v.regex(/^\//),
            v.description(
              'Полный путь каталога проекта; рабочая копия и часть общего репозитория — своей парой',
            ),
          ),
          project: v.pipe(
            v.string(),
            v.maxLength(MAX_NAME),
            v.description(
              '«компания/проект», у вложенной цели — «компания/проект/цель», по нынешним именам, до 300 знаков; регистр и лишние пробелы не важны',
            ),
          ),
        }),
      ),
      v.maxLength(MAX_DIRS),
      v.description(
        'Какой каталог машины какого проекта, до 200; вложенный важнее внешнего. Работа вне этих каталогов — чужая и не хранится, если проект не назвал сам агент',
      ),
    ),
  ),
};

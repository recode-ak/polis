import type { ChunkNoteVo, TurnVo } from './session.state';

/** Сколько знаков уходит модели; 99 % кусков короче. */
export const MAX_TALK = 200_000;

const CUT = ' […] ';

/** Чей это разговор: по этому модель понимает, о каком деле речь. */
export type TalkProject = {
  readonly name: string;
  readonly result: string;
  /** Прежние темы, новые сверху: то же дело модель зовёт так же. */
  readonly topics?: readonly string[];
};

/** Слова куска — то, что прочтёт модель. */
export class WorkTalk {
  constructor(
    readonly projectId: string,
    private readonly turns: readonly TurnVo[],
    private readonly note?: ChunkNoteVo,
  ) {}

  /** Одним текстом. Длинный — режутся ответы агента, реплики целы. */
  text(project: TalkProject): string {
    const whole = this.lay(project, Number.POSITIVE_INFINITY);
    if (whole.length <= MAX_TALK) return whole;
    const room = MAX_TALK - this.lay(project, 0).length;
    return this.lay(project, this.ceiling(room));
  }

  private lay(
    { name, result, topics = [] }: TalkProject,
    ceiling: number,
  ): string {
    return [
      `Проект: ${name}`,
      `Что он обещает: ${result}`,
      ...(topics.length > 0
        ? [['Прежние темы проекта:', ...topics].join('\n- ')]
        : []),
      ...this.noted(),
      ...this.turns.flatMap(({ reply, answers }) => [
        ...(reply ? [`Человек: ${reply.text}`] : []),
        ...answers.map((answer) => `Агент: ${shorten(answer, ceiling)}`),
      ]),
    ]
      .join('\n\n')
      .toWellFormed(); // разрез мог пройти внутри эмодзи
  }

  /** Слова агента о деле — до разговора и отдельно от него. */
  private noted(): readonly string[] {
    if (!this.note) return [];
    const { texts, blocker } = this.note;
    return [
      ...texts.map((text) => `Запись агента: ${text}`),
      ...(blocker ? [`Что мешает, по словам агента: ${blocker}`] : []),
      'Разговор:',
    ];
  }

  /** Потолок длины ответа, с которым все вместе займут `room`. */
  private ceiling(room: number): number {
    const lengths = this.turns
      .flatMap(({ answers }) => answers.map(({ length }) => length))
      .sort((a, b) => a - b);
    let left = Math.max(room, 0);
    for (const [i, length] of lengths.entries()) {
      const share = Math.floor(left / (lengths.length - i));
      if (length > share) return share;
      left -= length;
    }
    return Number.POSITIVE_INFINITY;
  }
}

/** Середина уходит первой: в начале ответа — о чём он, в конце — итог. */
function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const keep = max - CUT.length;
  if (keep <= 0) return '';
  const head = Math.ceil(keep / 2);
  return text.slice(0, head) + CUT + text.slice(text.length - (keep - head));
}

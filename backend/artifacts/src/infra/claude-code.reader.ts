import type {
  PathAction,
  ReadPart,
  SaidReply,
  SessionLine,
} from '@polis/domain/artifacts';
import type { SessionReader } from '../session/session-reader';
import { absPath, shellActions } from './paths';

/** Объект JSON: чего в нём нет или что другого вида, говорит проверка поля. */
type Json = Readonly<Record<string, unknown>>;

const isJson = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const json = (value: unknown): Json => (isJson(value) ? value : {});
const text = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

/** Блоки сообщения; строкой — это один блок текста. */
const blocks = (content: unknown): readonly Json[] => {
  if (typeof content === 'string') return [{ type: 'text', text: content }];
  return Array.isArray(content) ? content.filter(isJson) : [];
};

const texts = (content: unknown): readonly string[] =>
  blocks(content).flatMap(({ type, text: said }) =>
    type === 'text' && typeof said === 'string' ? [said] : [],
  );

const EDIT_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);

/** Что строка значит для хода; прочее ходу не важно. */
type Said = Pick<SessionLine, 'reply' | 'answers' | 'actions'>;

const NOTHING: Said = { answers: [], actions: [] };

/**
 * Файл сессии Claude Code: строка — JSON. Перенесено из chronicle
 * (`src/adapters/claude-code.ts`). Иначе здесь то, что реплику узнают по её
 * источнику: у канала стоит `isMeta`, а посланная посреди работы лежит
 * вложением.
 */
export class ClaudeCodeReader implements SessionReader {
  read(content: string): ReadPart {
    const lines: SessionLine[] = [];
    const broken: number[] = [];
    let launch: string | undefined;
    let offset = 0;
    // После последнего перевода строки — недописанное: его не берём.
    for (const raw of content.split('\n').slice(0, -1)) {
      const row = raw === '' ? {} : ClaudeCodeReader.parse(raw);
      const said = row && ClaudeCodeReader.said(row);
      const line = text(row?.uuid);
      const at = Date.parse(text(row?.timestamp) ?? '');
      launch ??= text(row?.cwd);
      if (!row || (said && (!line || Number.isNaN(at)))) broken.push(offset);
      else if (said && line) lines.push({ offset, line, at, ...said });
      offset += Buffer.byteLength(raw) + 1;
    }
    const read = { lines, end: offset, broken };
    return launch === undefined ? read : { ...read, launch };
  }

  private static parse(raw: string): Json | undefined {
    try {
      const row: unknown = JSON.parse(raw);
      return isJson(row) ? row : undefined;
    } catch {
      return undefined;
    }
  }

  private static said(row: Json): Said | undefined {
    const { content } = json(row.message);
    if (row.type === 'assistant') return ClaudeCodeReader.work(row, content);
    if (row.type === 'user') {
      // Результат инструмента пишется как `user`, но это работа агента; самого
      // вывода не берём.
      const isResult = blocks(content).some((b) => b.type === 'tool_result');
      return isResult ? NOTHING : ClaudeCodeReader.reply(row, content, false);
    }
    const attached = json(row.attachment);
    return row.type === 'attachment' && attached.type === 'queued_command'
      ? ClaudeCodeReader.reply(attached, attached.prompt, true)
      : undefined;
  }

  /**
   * Реплика человека — с клавиатуры или через канал. Другой агент,
   * уведомление, команда окна и сжатая история названы иначе или никак.
   */
  private static reply(
    { origin }: Json,
    content: unknown,
    queued: boolean,
  ): Said | undefined {
    const source = json(origin).kind;
    if (source !== 'human' && source !== 'channel') return undefined;
    const reply: SaidReply = {
      source,
      text: texts(content).join('\n'),
      queued,
    };
    return { ...NOTHING, reply };
  }

  private static work(row: Json, content: unknown): Said {
    const cwd = text(row.cwd) ?? '/';
    return {
      answers: texts(content).filter((said) => said.trim() !== ''),
      actions: blocks(content)
        .filter(({ type }) => type === 'tool_use')
        .flatMap((call) => ClaudeCodeReader.actions(call, cwd)),
    };
  }

  /** Пути вызова: правка, оболочка (cd, git), прочие — чтение и поиск. */
  private static actions(call: Json, cwd: string): readonly PathAction[] {
    const input = json(call.input);
    if (call.name === 'Bash') {
      return shellActions(text(input.command) ?? '', cwd);
    }
    const said = [input.file_path, input.notebook_path, input.path]
      .map(text)
      .find(Boolean);
    const path = said && absPath(said, cwd);
    const kind = EDIT_TOOLS.has(String(call.name)) ? 'edit' : 'read';
    return path ? [{ path, kind }] : [];
  }
}

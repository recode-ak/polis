import type { PathAction, ReadPart, SaidReply } from '@polis/domain/artifacts';
import type { SessionReader } from '../session/session-reader';
import {
  blocks,
  type Json,
  json,
  NOTHING,
  readLines,
  type Said,
  text,
  texts,
} from './json-lines';
import { absPath, shellActions } from './paths';

const EDIT_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);

/**
 * Файл сессии Claude Code: строка — JSON. Перенесено из chronicle
 * (`src/adapters/claude-code.ts`). Иначе здесь то, что реплику узнают по её
 * источнику: у канала стоит `isMeta`, а посланная посреди работы лежит
 * вложением.
 */
export class ClaudeCodeReader implements SessionReader {
  read(content: string): ReadPart {
    return readLines(content, 'uuid', ClaudeCodeReader.said);
  }

  private static said(row: Json): Said | undefined {
    const { content } = json(row.message);
    if (row.type === 'assistant') return ClaudeCodeReader.work(row, content);
    if (row.type === 'user') {
      // Результат инструмента пишется как `user`, но это работа агента; самого
      // вывода не берём.
      const isResult = blocks(content).some((b) => b.type === 'tool_result');
      return isResult ? NOTHING : ClaudeCodeReader.reply(row, content);
    }
    const attached = json(row.attachment);
    return row.type === 'attachment' && attached.type === 'queued_command'
      ? ClaudeCodeReader.reply(attached, attached.prompt)
      : undefined;
  }

  /**
   * Реплика человека — с клавиатуры или через канал. Другой агент,
   * уведомление, команда окна и сжатая история названы иначе или никак.
   */
  private static reply({ origin }: Json, content: unknown): Said | undefined {
    const source = json(origin).kind;
    if (source !== 'human' && source !== 'channel') return undefined;
    const reply: SaidReply = {
      source,
      text: texts(content).join('\n'),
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

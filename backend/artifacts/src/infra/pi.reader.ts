import type { PathAction, ReadPart } from '@polis/domain/artifacts';
import type { SessionReader } from '../session/session-reader';
import {
  blocks,
  type Json,
  json,
  NOTHING,
  parseLine,
  readLines,
  type Said,
  text,
  texts,
} from './json-lines';
import { absPath, shellActions } from './paths';

const EDIT_TOOLS = new Set(['edit', 'write']);

/** pi раскрывает навык прямо в реплике: оставляем только его имя. */
const collapseSkills = (said: string) =>
  said.replace(/<skill name="([^"]+)"[^>]*>[\s\S]*?<\/skill>/g, '[скил $1]');

/**
 * Файл сессии pi: заголовок, дальше записи дерева. Перенесено из chronicle
 * (`src/adapters/pi.ts`). Дерево не разбирается: брошенная через `/tree` ветка
 * — такие же ходы, записанные раньше.
 */
export class PiReader implements SessionReader {
  read(content: string, head?: string): ReadPart {
    // Каталог запуска называет только заголовок: в первой части он в ней самой,
    // дальше — в `head`.
    let cwd = text(parseLine(head ?? '')?.cwd);
    const read = readLines(content, 'id', (row) => {
      if (row.type === 'session') cwd ??= text(row.cwd);
      return row.type === 'message'
        ? PiReader.said(json(row.message), cwd ?? '/')
        : undefined;
    });
    return cwd === undefined ? read : { ...read, launch: cwd };
  }

  private static said({ role, content }: Json, cwd: string): Said | undefined {
    if (role === 'user') {
      // Канал у pi от клавиатуры не отличить.
      const said = collapseSkills(texts(content).join('\n'));
      return { ...NOTHING, reply: { source: 'human', text: said } };
    }
    // Самого вывода инструмента не берём.
    if (role === 'toolResult') return NOTHING;
    if (role !== 'assistant') return undefined;
    return {
      answers: texts(content).filter((said) => said.trim() !== ''),
      actions: blocks(content)
        .filter(({ type }) => type === 'toolCall')
        .flatMap((call) => PiReader.actions(call, cwd)),
    };
  }

  /** Пути вызова: правка, оболочка (cd, git), прочие — чтение и поиск. */
  private static actions(call: Json, cwd: string): readonly PathAction[] {
    const args = json(call.arguments);
    if (call.name === 'bash') {
      return shellActions(text(args.command) ?? '', cwd);
    }
    const said = text(args.path);
    const path = said && absPath(said, cwd);
    const kind = EDIT_TOOLS.has(String(call.name)) ? 'edit' : 'read';
    return path ? [{ path, kind }] : [];
  }
}

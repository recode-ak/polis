import type { PathAction, ReadPart } from '@polis/domain/artifacts';
import type { SessionReader } from '../session/session-reader';
import {
  acted,
  blocks,
  type Json,
  json,
  NOTHING,
  outputs,
  parseLine,
  readLines,
  type Said,
  text,
  texts,
} from './json-lines';
import { absPath, shellActions } from './paths';

const EDIT_TOOLS = new Set(['edit', 'write']);

const SKILL = /<skill name="([^"]+)"[^<>\n]*>\n/y;
const SKILL_END = '\n</skill>';

/**
 * pi раскрывает навык прямо в реплике: оставляем только его имя. Конец блока —
 * `</skill>` с новой строки, как у самого pi. Поиском, а не одним образцом: тот
 * на незакрытых блоках растёт квадратично.
 */
function collapseSkills(said: string): string {
  let collapsed = '';
  let kept = 0;
  let open = said.indexOf('<skill name="');
  while (open >= 0) {
    SKILL.lastIndex = open;
    const name = SKILL.exec(said)?.[1];
    if (name !== undefined) {
      const end = said.indexOf(SKILL_END, SKILL.lastIndex);
      // Нет конца здесь — нет и дальше.
      if (end < 0) break;
      collapsed += `${said.slice(kept, open)}[скил ${name}]`;
      kept = end + SKILL_END.length;
    }
    open = said.indexOf('<skill name="', Math.max(kept, open + 1));
  }
  return collapsed + said.slice(kept);
}

const FILE_END = '</file>';

/**
 * `pi @файл` вкладывает в реплику файл целиком и полный путь к нему — до
 * `[файл]`. От первого блока до последнего `</file>`: внутри файла может быть
 * что угодно, и `</file>` тоже.
 */
function collapseFiles(said: string): string {
  const open = said.indexOf('<file name="');
  const end = said.lastIndexOf(FILE_END);
  if (open < 0 || end < open) return said;
  return `${said.slice(0, open)}[файл]${said.slice(end + FILE_END.length)}`;
}

const momentOf = (value: unknown): number | undefined => {
  const at = Date.parse(text(value) ?? '');
  return Number.isNaN(at) ? undefined : at;
};

/**
 * Файл сессии pi: заголовок, дальше записи дерева. Перенесено из chronicle
 * (`src/adapters/pi.ts`). Дерево не разбирается: брошенная через `/tree` ветка
 * — такие же ходы, записанные раньше.
 */
export class PiReader implements SessionReader {
  read(content: string, head?: string): ReadPart {
    // Каталог запуска и начало сессии называет только заголовок: в первой части
    // он в ней самой, дальше — в `head`.
    const header = parseLine(head ?? '');
    let cwd = text(header?.cwd);
    let born = momentOf(header?.timestamp);
    const read = readLines(content, 'id', (row) => {
      if (row.type === 'session') {
        cwd ??= text(row.cwd);
        born ??= momentOf(row.timestamp);
      }
      if (row.type !== 'message') return undefined;
      // Старше заголовка — история, унаследованная копией: она была у оригинала,
      // а пути в ней шли бы уже от каталога копии.
      const at = momentOf(row.timestamp);
      if (at !== undefined && born !== undefined && at < born) return undefined;
      return PiReader.said(row, cwd ?? '/');
    });
    return cwd === undefined ? read : { ...read, launch: cwd };
  }

  private static said(row: Json, cwd: string): Said | undefined {
    const { role, content } = json(row.message);
    if (role === 'user') {
      // Канал у pi от клавиатуры не отличить.
      const said = collapseSkills(collapseFiles(texts(content).join('\n')));
      return { ...NOTHING, reply: { source: 'human', text: said } };
    }
    // Самого вывода инструмента не берём — только запись о сделанном.
    if (role === 'toolResult') return outputs(row, texts(content));
    if (role !== 'assistant') return undefined;
    return {
      answers: texts(content).filter((said) => said.trim() !== ''),
      ...acted(
        blocks(content)
          .filter(({ type }) => type === 'toolCall')
          .map((call) => PiReader.actions(call, cwd)),
      ),
    };
  }

  /** Пути вызова: правка, оболочка (cd, git), прочие — чтение и поиск. */
  private static actions(
    call: Json,
    cwd: string,
  ): readonly PathAction[] | undefined {
    const args = json(call.arguments);
    if (call.name === 'bash') {
      return shellActions(text(args.command) ?? '', cwd);
    }
    // `@` перед путём pi снимает сам, прежде чем открыть файл.
    const said = text(args.path)?.replace(/^@/, '');
    const path = said && absPath(said, cwd);
    const kind = EDIT_TOOLS.has(String(call.name)) ? 'edit' : 'read';
    return path ? [{ path, kind }] : [];
  }
}

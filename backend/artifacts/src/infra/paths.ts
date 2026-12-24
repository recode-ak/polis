import { posix } from 'node:path';
import type { PathAction } from '@polis/domain/artifacts';

// Перенесено из chronicle, src/adapters/paths.ts. Там разбор шёл на той же
// машине, что и сессия, поэтому дом и вид путей брались у процесса.

/** Дом человека в начале пути: `/home/имя`, `/Users/имя` или `/root`. */
const HOME = /^(?:\/(?:home|Users)\/[^/]+|\/root)(?=\/|$)/;

/**
 * Полный путь на машине человека. `~` — его дом, а виден он только по
 * каталогу строки; не виден — `undefined`.
 */
export function absPath(path: string, cwd: string): string | undefined {
  if (path !== '~' && !path.startsWith('~/')) return posix.resolve(cwd, path);
  const home = HOME.exec(cwd)?.[0];
  return home && home + path.slice(1);
}

const unquote = (said: string) => said.replace(/^(["'])(.*)\1$/, '$2');

const ARG = String.raw`("[^"]*"|'[^']*'|[^\s;&|)]+)`;
/** Начало команды: строки или после `;`, `&`, `|`, `(`. */
const START = String.raw`(?:^|[;&|(])\s*`;
const CD = new RegExp(String.raw`${START}cd\s+${ARG}`, 'g');
const GIT_C = new RegExp(String.raw`${START}git\s+-C\s+${ARG}`, 'g');
const GIT = new RegExp(String.raw`${START}git\s`);
const SSH = /(?:^|[;&|(\s])ssh\s/;

/**
 * Где работала команда: `cd` и `git -C` — их пути, `git` без них — каталог
 * строки. С `ssh` — на другой машине: путей нет.
 */
export function shellActions(command: string, cwd: string): PathAction[] {
  if (SSH.test(command)) return [];
  const named = [...command.matchAll(CD), ...command.matchAll(GIT_C)];
  const paths = named.map(([, said = '']) => absPath(unquote(said), cwd));
  if (named.length === 0 && GIT.test(command)) paths.push(cwd);
  return [...new Set(paths)].flatMap((path) =>
    path === undefined ? [] : [{ path, kind: 'shell' }],
  );
}

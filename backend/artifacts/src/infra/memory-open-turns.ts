import type { OpenTurn, SessionSource } from '@polis/domain/artifacts';
import type { OpenTurns } from '../session/open-turns';

/** Незаконченные ходы — в памяти процесса, до его перезапуска. */
export class MemoryOpenTurns implements OpenTurns {
  private readonly turns = new Map<string, OpenTurn>();

  find(
    source: SessionSource,
    file: string,
    kept: number,
  ): OpenTurn | undefined {
    const open = this.turns.get(keyOf(source, file));
    return open?.kept === kept ? open : undefined;
  }

  keep(source: SessionSource, file: string, open: OpenTurn | undefined): void {
    const key = keyOf(source, file);
    if (open) this.turns.set(key, open);
    else this.turns.delete(key);
  }
}

const keyOf = ({ personId, agent, session }: SessionSource, file: string) =>
  [personId, agent, session, file].join('/');

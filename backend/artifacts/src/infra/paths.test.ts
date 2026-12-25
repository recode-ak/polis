import { describe, expect, it } from 'bun:test';
import { absPath, shellActions } from './paths';

// Перенесено из chronicle, src/adapters/paths.test.ts.

describe('absPath', () => {
  it('относительный путь — от каталога строки', () => {
    expect(absPath('src/a.ts', '/repo')).toBe('/repo/src/a.ts');
    expect(absPath('../b', '/repo/a')).toBe('/repo/b');
    expect(absPath('/etc/x', '/repo')).toBe('/etc/x');
  });

  it('~ — дом того, чья сессия: по его каталогу', () => {
    expect(absPath('~/w/x', '/home/ann/w/y')).toBe('/home/ann/w/x');
    expect(absPath('~', '/Users/ann')).toBe('/Users/ann');
    expect(absPath('~/x', '/root/y')).toBe('/root/x');
  });

  it('дома не видно — пути нет', () => {
    expect(absPath('~/x', '/srv/app')).toBeUndefined();
    expect(absPath('~/x', '/rooted')).toBeUndefined();
  });
});

describe('shellActions', () => {
  it('cd — путь: в цепочке и в кавычках', () => {
    expect(shellActions('cd /w/chron && bun test', '/school')).toEqual([
      { path: '/w/chron', kind: 'shell' },
    ]);
    expect(shellActions('ls; cd "../other dir" && make', '/a/b')).toEqual([
      { path: '/a/other dir', kind: 'shell' },
    ]);
  });

  it('git -C — путь, git сам — каталог строки', () => {
    expect(shellActions('git -C ~/x status', '/home/ann')).toEqual([
      { path: '/home/ann/x', kind: 'shell' },
    ]);
    expect(shellActions('git commit -m "x"', '/repo')).toEqual([
      { path: '/repo', kind: 'shell' },
    ]);
  });

  it('один путь дважды — одно действие; дома не видно — ни одного', () => {
    expect(shellActions('cd /a && git -C /a log', '/b')).toHaveLength(1);
    expect(shellActions('cd ~/x && ls', '/srv')).toEqual([]);
  });

  it('внутри ssh — другая машина: путей нет', () => {
    expect(shellActions('ssh host "cd ~/ops && git pull"', '/repo')).toEqual(
      [],
    );
    expect(shellActions("cd /repo && ssh host 'git log'", '/a')).toEqual([]);
  });

  it('без cd и git путей нет', () => {
    expect(shellActions('bun test && echo cd', '/repo')).toEqual([]);
  });

  it('одна запись агента — не работа, и cd ради неё тоже; рядом с делом — дело', () => {
    for (const command of [
      'polis work "раз"',
      'cd /w/a && polis work "раз; два && три" --stage 3 2>&1',
      'polis work \'раз\' --blocker "ждём \\"доступ\\""; ~/bin/polis projects',
    ]) {
      expect(shellActions(command, '/repo')).toBeUndefined();
    }
    expect(shellActions('git push && polis work "раз"', '/repo')).toEqual([
      { path: '/repo', kind: 'shell' },
    ]);
    expect(shellActions('cd /w/a', '/repo')).toHaveLength(1);
    expect(shellActions('echo polis work', '/repo')).toEqual([]);
  });
});

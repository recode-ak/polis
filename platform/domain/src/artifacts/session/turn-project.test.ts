import { describe, expect, it } from 'bun:test';
import { type TurnAction, turnPlaces } from './turn-project';

// Перенесено из chronicle, src/domain/turn-project.test.ts.

const act = (place: string | null, kind: TurnAction['kind']) => ({
  place,
  kind,
});

describe('turnPlaces', () => {
  it('побеждает место с наибольшим весом: правка важнее двух чтений', () => {
    const turn = [act('a', 'read'), act('a', 'read'), act('b', 'edit')];
    expect(turnPlaces([turn], 'a')).toEqual(['b']);
  });

  it('правка перевешивает команду, команда — чтение, а две команды — правку', () => {
    const [read, shell] = [act('a', 'read'), act('b', 'shell')];
    expect(turnPlaces([[read, shell]], null)).toEqual(['b']);
    const edit = act('c', 'edit');
    expect(turnPlaces([[shell, edit]], null)).toEqual(['c']);
    expect(turnPlaces([[edit, shell, shell]], null)).toEqual(['b']);
  });

  it('ход без путей — в месте прошлого, первый — где запустили', () => {
    const turns = [[], [act('b', 'edit')], []];
    expect(turnPlaces(turns, 'a')).toEqual(['a', 'b', 'b']);
  });

  it('путь вне репозиториев не считается: остаётся прошлое место или никакого', () => {
    const turns = [[act(null, 'edit')]];
    expect(turnPlaces(turns, null)).toEqual([null]);
    expect(turnPlaces(turns, 'a')).toEqual(['a']);
  });

  it('поровну — место прошлого хода, а нет его среди них — первое', () => {
    const both = [act('a', 'read'), act('b', 'read')];
    expect(turnPlaces([[act('b', 'read')], both], 'a')).toEqual(['b', 'b']);
    expect(turnPlaces([both], 'c')).toEqual(['a']);
  });
});

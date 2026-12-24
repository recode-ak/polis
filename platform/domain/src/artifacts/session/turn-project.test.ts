import { describe, expect, it } from 'bun:test';
import { type TurnAction, turnPlaces } from './turn-project';

// Перенесено из chronicle, src/domain/turn-project.test.ts; случаи с чужим — свои.

const act = (place: string | null, kind: TurnAction['kind']) => ({
  place,
  kind,
});

/** Все места — проекты, кроме `x` и `y`. */
const places = (turns: readonly TurnAction[][], before: string | null) =>
  turnPlaces(turns, before, (place) => place !== 'x' && place !== 'y');

describe('turnPlaces', () => {
  it('побеждает место с наибольшим весом: правка важнее двух чтений', () => {
    const turn = [act('a', 'read'), act('a', 'read'), act('b', 'edit')];
    expect(places([turn], 'a')).toEqual(['b']);
  });

  it('правка перевешивает команду, команда — чтение, а две команды — правку', () => {
    const [read, shell] = [act('a', 'read'), act('b', 'shell')];
    expect(places([[read, shell]], null)).toEqual(['b']);
    const edit = act('c', 'edit');
    expect(places([[shell, edit]], null)).toEqual(['c']);
    expect(places([[edit, shell, shell]], null)).toEqual(['b']);
  });

  it('ход без путей — в месте прошлого, первый — где запустили', () => {
    const turns = [[], [act('b', 'edit')], []];
    expect(places(turns, 'a')).toEqual(['a', 'b', 'b']);
  });

  it('путь вне репозиториев не считается: остаётся прошлое место или никакого', () => {
    const turns = [[act(null, 'edit')]];
    expect(places(turns, null)).toEqual([null]);
    expect(places(turns, 'a')).toEqual(['a']);
  });

  it('поровну — место прошлого хода, а нет его среди них — первое', () => {
    const both = [act('a', 'read'), act('b', 'read')];
    expect(places([[act('b', 'read')], both], 'a')).toEqual(['b', 'b']);
    expect(places([both], 'c')).toEqual(['a']);
  });

  it('поровну с чужим после чужого или ниоткуда — вне проектов', () => {
    const mixed = [act('a', 'read'), act('x', 'read')];
    const three = [act('b', 'read'), ...mixed];
    expect(places([mixed, three], null)).toEqual([null, null]);
    expect(places([mixed, three], 'y')).toEqual([null, null]);
    expect(places([mixed], 'x')).toEqual(['x']);
    // Одно место тяжелее — прошлое не важно.
    expect(places([[act('a', 'edit'), act('x', 'read')]], 'x')).toEqual(['a']);
    expect(places([mixed], 'a')).toEqual(['a']);
    // После проекта, которого среди равных нет, — первое в ходе.
    expect(places([mixed], 'c')).toEqual(['a']);
  });

  it('поровну одни проекты после чужого или ниоткуда — первый в ходе', () => {
    const [a, b] = [act('a', 'read'), act('b', 'read')];
    for (const before of ['x', null]) {
      expect(places([[a, b]], before)).toEqual(['a']);
      expect(places([[b, a]], before)).toEqual(['b']);
    }
  });

  it('поровну одни проекты после чужого или ниоткуда — первый в ходе', () => {
    const [a, b] = [act('a', 'read'), act('b', 'read')];
    for (const before of ['x', null]) {
      expect(places([[a, b]], before)).toEqual(['a']);
      expect(places([[b, a]], before)).toEqual(['b']);
    }
  });
});

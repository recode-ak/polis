import { describe, expect, it } from 'bun:test';
import { PolisErrors } from '@polis/domain/polis/contract';
import {
  ExternalCancelTaskUcDef,
  ExternalCompleteTaskUcDef,
  ExternalCreateTaskUcDef,
  ExternalDeclineTaskUcDef,
  ExternalEraseTaskWordsUcDef,
  ExternalGetTaskUcDef,
  ExternalSayTaskWordsUcDef,
  ExternalTakeTaskUcDef,
  TaskErrors,
} from '@polis/domain/projects/contract';
import { type AnyErrorDef, CoreErrors } from 'dmg-core';
import { TaskRefusals } from './task-refusals';

const { read, decide, give } = TaskRefusals;

/** Коды операций, которым слов нет; отказ права и молчание бывают у всех. */
const unsaid = (
  texts: Readonly<Record<string, string>>,
  ...ucs: readonly { readonly errors: readonly AnyErrorDef[] }[]
) =>
  [
    CoreErrors.SERVICE_UNAVAILABLE,
    CoreErrors.ACCESS_DENIED,
    ...ucs.flatMap(({ errors }) => errors),
  ]
    .map(({ code }) => code)
    .filter((code) => texts[code] === undefined);

describe('Слова отказов', () => {
  it('есть у каждого отказа решений и чтения поручения', () => {
    expect(
      unsaid(
        decide,
        ExternalGetTaskUcDef,
        ExternalTakeTaskUcDef,
        ExternalCompleteTaskUcDef,
        ExternalDeclineTaskUcDef,
        ExternalCancelTaskUcDef,
        ExternalSayTaskWordsUcDef,
        ExternalEraseTaskWordsUcDef,
      ),
    ).toEqual([]);
  });

  it('есть у каждого отказа постановки, кроме отказов о цели', () => {
    const ofGoal = unsaid(give, ExternalCreateTaskUcDef);

    expect(ofGoal.filter((code) => !/PROJECT|GOAL/.test(code))).toEqual([]);
  });

  it('у решений — у каждого отказа свои', () => {
    expect(decide).toEqual({
      [CoreErrors.SERVICE_UNAVAILABLE.code]:
        'Задачи временно недоступны. Попробуй чуть позже.',
      [CoreErrors.ACCESS_DENIED.code]:
        'Тебе её уже не изменить: задачу передали другим или ты там больше не состоишь.',
      [PolisErrors.NOT_FOUND.code]: 'Такой задачи нет.',
      [PolisErrors.OWNER_APP_OTHER.code]:
        'Эту задачу ведут в другом приложении.',
      [TaskErrors.NOT_FOUND.code]: 'Такой задачи нет.',
      [TaskErrors.CLOSED.code]: 'Задачу уже закрыли.',
      [TaskErrors.TAKEN.code]: 'Задачу уже делают.',
      [TaskErrors.ALREADY_DECLINED.code]: 'От этой задачи уже был отказ.',
      [TaskErrors.OF_APP.code]: 'Эту задачу закроет само приложение.',
      [TaskErrors.NOT_DONE.code]: 'У этой задачи отчёта нет.',
      [TaskErrors.NOTHING_CHANGED.code]: 'Отчёт уже такой.',
    });
  });

  it('polis не отвечает — одни слова на всех', () => {
    const { code } = CoreErrors.SERVICE_UNAVAILABLE;

    expect(read[code]).toBe('Задачи временно недоступны. Попробуй чуть позже.');
    expect([decide[code], give[code]]).toEqual([read[code], read[code]]);
  });

  it('один отказ в разных местах — разные слова', () => {
    const { code } = PolisErrors.NOT_FOUND;

    expect(decide[code]).toBe('Такой задачи нет.');
    expect(give[code]).toBe('Этого места больше нет.');
  });

  it('экранов заготовки не называют: у приложения их может не быть', () => {
    const said = [read, decide, give].flatMap((texts) => Object.values(texts));

    expect(said.join(' ')).not.toMatch(/«/);
    expect(give[TaskErrors.ID_TAKEN.code]).toBe('Эта задача уже поставлена.');
  });
});

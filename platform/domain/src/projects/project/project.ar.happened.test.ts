import { describe, expect, it } from 'bun:test';
import { expectOk } from 'dmg-core/testing';
import { ProjectAr } from './project.ar';
import {
  allAccepted,
  create,
  ID,
  LEADER,
  POLIS,
  said,
  T0,
  T4,
  VERA,
} from './project.ar.fixture';

// Перенесённые заведение и закрытие: день события рядом с днём записи.

const happened = {
  ...({ day: '2025-05-14', approximate: true, imported: true } as const),
};

describe('ProjectAr: день события', () => {
  it('заведение: в проекте и в записи', () => {
    const input = {
      ...{ uuid: ID, polisId: POLIS, name: 'Поток', result: 'Прошли' },
      ...{ managerId: VERA, happened },
    };
    const project = expectOk(ProjectAr.create(input, LEADER, T0));
    expect(project.details()).toMatchObject({ since: T0, happened });
    expect(said(project)).toMatchObject([{ kind: 'created', happened }]);
  });

  const WAYS = {
    completed: (p: ProjectAr) => p.complete(LEADER, T4, 'курс', happened),
    stopped: (p: ProjectAr) => p.stop('бросили', LEADER, T4, happened),
    cancelled: (p: ProjectAr) => p.cancel('ошибка', LEADER, T4, happened),
  };

  it.each(Object.entries(WAYS))(
    '%s: в проекте, в записи и в словах своему полису',
    (_, close) => {
      const project = allAccepted();
      project.pullEvents();
      expectOk(close(project));
      expect(project.details().closed).toMatchObject({ at: T4, happened });
      expect(said(project)).toMatchObject([{ at: T4, happened }]);
      expect(project.closing().happened).toEqual(happened);
    },
  );

  it('дня не назвали — поля нет', () => {
    const project = create();
    expectOk(project.stop('бросили', LEADER, T4));
    const seen = [project.details(), said(project), project.closing()];
    expect(JSON.stringify(seen)).not.toContain('happened');
    expect(project.closing()).toEqual({
      basis: 'Проект «open-polis» остановлен',
    });
  });
});

import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import * as v from 'valibot';
import { ExternalGetProjectUcDef, GetProjectUcDef } from '../contract';
import { ProjectAr } from './project.ar';
import { create, LEADER, T1 } from './project.ar.fixture';
import { ProjectState } from './project.state';

/** Поля стадий в хранении: пишутся, чтобы прежний код открыл дело. */
const PAST = {
  ...{ stages: [], dropped: [] },
  ...{ stageDueMoves: 0, addedAfterStart: 0 },
};

describe('Поля прежних стадий', () => {
  it('в снимке нового дела — пустые: прежний код его откроет', () => {
    expect(create().snapshot()).toMatchObject(PAST);
  });

  it('дело без них открывается и меняется', () => {
    const { stages, dropped, stageDueMoves, addedAfterStart, ...rest } =
      create().snapshot();
    expect({ stages, dropped, stageDueMoves, addedAfterStart }).toEqual(PAST);
    const project = ProjectAr.restore(v.parse(ProjectState, rest));

    const said = expectErr(
      project.complete(LEADER, T1),
      'PROJECT_STAGES_NOT_ACCEPTED',
    );
    expect(said.payload).toEqual({ accepted: 0, total: 0 });
    expectOk(project.complete(LEADER, T1, 'Сайт открыт'));
    expect(v.safeParse(ProjectState, project.snapshot()).success).toBe(true);
  });

  it('в ответе — только у сервиса: договор тега их не называет', () => {
    const past = ['stages', 'dropped', 'progress'];
    const fields = Object.keys(ExternalGetProjectUcDef.output.entries);
    expect(Object.keys(GetProjectUcDef.output.entries)).toEqual(
      expect.arrayContaining(past),
    );
    expect(fields.filter((name) => past.includes(name))).toEqual([]);
  });
});

import { describe, expect, it } from 'bun:test';
import * as activities from './activities';
import * as apps from './apps';
import * as history from './history';
import * as labor from './labor';
import * as polis from './polis';
import * as projects from './projects';
import * as questionnaires from './questionnaires';
import * as reports from './reports';

// Приложение берёт операцию по имени: `this.call(GrantVoiceUcDef, …)`.

describe.each([
  { entry: 'polis', def: polis.PolisModuleDef, out: polis },
  { entry: 'projects', def: projects.ProjectsModuleDef, out: projects },
  { entry: 'labor', def: labor.LaborModuleDef, out: labor },
  { entry: 'history', def: history.HistoryModuleDef, out: history },
  { entry: 'reports', def: reports.ReportsModuleDef, out: reports },
  {
    ...{ entry: 'questionnaires', out: questionnaires },
    def: questionnaires.QuestionnairesModuleDef,
  },
  {
    ...{ entry: 'activities', out: activities },
    def: activities.ActivitiesModuleDef,
  },
  { entry: 'apps', def: apps.AppsModuleDef, out: apps },
])('вход open-polis/$entry', ({ def, out }) => {
  it('отдаёт каждую операцию договора под её именем, и только их', () => {
    const given = Object.entries(out)
      .filter(([exported]) => exported.endsWith('UcDef'))
      .map(([exported, uc]) => [exported, 'name' in uc && String(uc.name)]);
    const expected = def.useCases.map(({ name }) => {
      const own = String(name);
      return [`${own[0]?.toUpperCase()}${own.slice(1)}UcDef`, own];
    });

    expect(given.sort()).toEqual(expected.sort());
  });
});

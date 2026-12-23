import { expect, it } from 'bun:test';
import { CreateProjectUcDef } from '@polis/domain/projects';
import { expectOk, TEST_TRACE, useTempDir } from 'dmg-core/testing';
import { ProjectJsonRepo } from './infra/project.json-repo';
import {
  as,
  LEADER,
  POLIS,
  ProjectUcStand,
  VERA,
} from './project/uc/project-uc.fixture';
import { createProjectsModule } from './projects.module';

const dir = useTempDir('projects-module-');

// Smoke модуля: собран на настоящем репозитории и пишет на диск. Сценарии
// операций — в их тестах.
it('createProjectsModule: команда пишет проект на диск', async () => {
  const file = dir().file('projects.project.json');
  const module = createProjectsModule({
    ...new ProjectUcStand().deps,
    projectRepo: new ProjectJsonRepo(file),
  });

  const res = await module.dispatch(
    CreateProjectUcDef.command({
      polisId: POLIS,
      name: 'open-polis',
      result: 'Работает',
      managerId: VERA,
    }),
    as(LEADER),
    TEST_TRACE,
  );

  const { projectId } = expectOk(res);
  const stored = await new ProjectJsonRepo(file).findById(projectId);
  expect(stored?.details().name).toBe('open-polis');
});

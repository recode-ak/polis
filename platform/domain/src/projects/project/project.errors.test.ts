import { expect, it } from 'bun:test';
import { testUuid } from 'dmg-core/testing';
import * as v from 'valibot';
import { ProjectErrors } from './project.errors';

it('PROJECT_INSIDE_OPEN от прежнего сервиса, без tasks, новый клиент читает', () => {
  const payload = { projects: [], polises: [] };
  const { INSIDE_OPEN } = ProjectErrors;
  expect(v.parse(INSIDE_OPEN.payload, payload)).toEqual(payload);
});

it('PROJECT_INSIDE_OPEN: строка задачи без personIds и app — тоже читается', () => {
  const tasks = [{ taskId: testUuid('task'), text: 'Позвонить' }];
  const payload = { projects: [], polises: [], tasks };
  const { INSIDE_OPEN } = ProjectErrors;
  expect(v.parse(INSIDE_OPEN.payload, payload)).toEqual(payload);
});

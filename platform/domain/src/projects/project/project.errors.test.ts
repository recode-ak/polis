import { expect, it } from 'bun:test';
import * as v from 'valibot';
import { ProjectErrors } from './project.errors';

it('PROJECT_INSIDE_OPEN от прежнего сервиса, без tasks, новый клиент читает', () => {
  const payload = { projects: [], polises: [] };
  const { INSIDE_OPEN } = ProjectErrors;
  expect(v.parse(INSIDE_OPEN.payload, payload)).toEqual(payload);
});

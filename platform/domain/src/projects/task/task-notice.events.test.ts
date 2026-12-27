import { describe, expect, it } from 'bun:test';
import { TaskEvents } from './task.events';
import { TaskNoticeEvents } from './task-notice.events';

// По признаку `exposed` разводка отличает весть от записи: ошибись он — весть
// легла бы в файл событий, а запись со словами людей ушла бы приложению.
describe('TaskNoticeEvents: наружу — вести и только они', () => {
  it.each(Object.values(TaskNoticeEvents))('$name — наружу', (def) => {
    expect(def.exposed).toBe(true);
  });

  it.each(Object.values(TaskEvents))('$name — запись, только своя', (def) => {
    expect(def.exposed).toBe(false);
  });
});

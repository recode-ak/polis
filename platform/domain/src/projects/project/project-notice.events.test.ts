import { describe, expect, it } from 'bun:test';
import { ProjectEvents } from './project.events';
import { ProjectNoticeEvents } from './project-notice.events';

// По признаку `exposed` разводка отличает весть от записи: ошибись он — весть
// легла бы в файл событий, а запись со словами людей ушла бы приложению.
describe('ProjectNoticeEvents: наружу — вести и только они', () => {
  it.each(Object.values(ProjectNoticeEvents))('$name — наружу', (def) => {
    expect(def.exposed).toBe(true);
  });

  it.each(Object.values(ProjectEvents))(
    '$name — запись, только своя',
    (def) => {
      expect(def.exposed).toBe(false);
    },
  );
});

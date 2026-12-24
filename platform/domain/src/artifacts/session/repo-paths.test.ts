import { describe, expect, it } from 'bun:test';
import { testUuid } from 'dmg-core/testing';
import { RepoPaths } from './repo-paths';

const POLIS = testUuid('polis');
const SCHOOL = testUuid('school');

const paths = new RepoPaths(
  [
    { dir: '/w/polis', repo: 'git@host.test:a/polis.git' },
    { dir: '/w/polis/vendor/lib', repo: 'https://host.test/other/lib' },
    { dir: '/w/polis-old', repo: 'https://host.test/other/old' },
    { dir: '/w/old-copy', repo: 'https://host.test/other/old' },
    { dir: '/w/school/', repo: 'https://host.test/a/school' },
    { dir: '/w/notes', repo: '' },
    { dir: '/w/drafts', repo: '' },
  ],
  [
    { repo: 'git@host.test:a/polis.git', projectId: POLIS },
    { repo: 'https://host.test/a/school', projectId: SCHOOL },
  ],
);

describe('RepoPaths', () => {
  it('каталог репозитория и всё под ним — его проект', () => {
    expect(paths.placeOf('/w/polis')).toBe(POLIS);
    expect(paths.placeOf('/w/polis/src/a.ts')).toBe(POLIS);
    expect(paths.placeOf('/w/school/a.ts')).toBe(SCHOOL);
    expect(paths.projectOf(POLIS)).toBe(POLIS);
  });

  it('чужой внутри своего и сосед с похожим именем — не проект', () => {
    for (const path of ['/w/polis/vendor/lib/a.ts', '/w/polis-old/a.ts']) {
      const place = paths.placeOf(path);
      expect(place).not.toBeNull();
      expect(paths.projectOf(place)).toBeUndefined();
    }
  });

  it('чужой репозиторий в двух каталогах — одно место: весит вместе', () => {
    expect(paths.placeOf('/w/old-copy/a')).toBe(
      paths.placeOf('/w/polis-old/a') as string,
    );
  });

  it('репозитории без адреса — места, и разные', () => {
    const [notes, drafts] = ['/w/notes/a', '/w/drafts/a'].map((path) =>
      paths.placeOf(path),
    );
    expect(notes).not.toBeNull();
    expect(notes).not.toBe(drafts as string);
    expect(paths.projectOf(notes as string)).toBeUndefined();
  });

  it('вне репозиториев — места нет', () => {
    expect(paths.placeOf('/tmp/a.ts')).toBeNull();
    expect(paths.projectOf(null)).toBeUndefined();
  });
});

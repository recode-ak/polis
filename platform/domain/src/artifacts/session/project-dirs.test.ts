import { describe, expect, it } from 'bun:test';
import { testUuid } from 'dmg-core/testing';
import { ProjectDirs } from './project-dirs';

const POLIS = testUuid('polis');
const SCHOOL = testUuid('school');

const dirs = new ProjectDirs(
  [
    { dir: '/w/polis', project: 'studio/Полис' },
    { dir: '/w/polis/vendor/school', project: '  STUDIO/школа ' },
    { dir: '/w/copy/', project: 'studio/полис' },
    { dir: '/w/old', project: 'studio/завод' },
    { dir: '/w/older', project: 'studio/завод' },
    { dir: '/home/ann/.work/polis', project: 'studio/полис' },
  ],
  [
    { projectId: POLIS, address: 'studio/полис' },
    { projectId: SCHOOL, address: 'studio/Школа' },
  ],
);
const projectAt = (path: string) => dirs.projectOf(dirs.placeOf(path));

describe('ProjectDirs', () => {
  it('каталог и всё под ним — его проект; каталогов у проекта бывает несколько', () => {
    for (const path of ['/w/polis', '/w/polis/src/a.ts', '/w/copy/a.ts']) {
      expect(projectAt(path)).toBe(POLIS);
    }
  });

  it('вложенный каталог важнее внешнего', () => {
    expect(projectAt('/w/polis/vendor/school/a.ts')).toBe(SCHOOL);
    expect(projectAt('/w/polis/vendor/a.ts')).toBe(POLIS);
  });

  it('путь вне названных и каталог неизвестного проекта — чужая работа: место есть, проекта нет', () => {
    for (const path of [
      '/w/alien/a.ts',
      '/w/polis-old/a.ts',
      '/w/old/a.ts',
      '/home/ann',
      '/home/ann/notes/a.md',
      '/tmpfiles/a',
    ]) {
      expect(dirs.placeOf(path)).not.toBeNull();
      expect(projectAt(path)).toBeUndefined();
    }
  });

  it('`/tmp` и каталоги на точку в доме — служебное: места нет; названный из них — есть', () => {
    for (const path of [
      '/tmp',
      '/tmp/a.ts',
      '/home/ann/.claude/x.md',
      '/Users/ann/.pi/x.md',
      '/root/.ssh/config',
      '',
    ]) {
      expect(dirs.placeOf(path)).toBeNull();
    }
    expect(projectAt('/home/ann/.work/polis/a.ts')).toBe(POLIS);
    expect(dirs.projectOf(null)).toBeUndefined();
  });

  it('проект по имени: регистр и лишние пробелы не в счёт; неизвестные названы по разу', () => {
    expect(dirs.projectNamed(' Studio/ПОЛИС ')).toBe(POLIS);
    expect(dirs.projectNamed('studio/завод')).toBeUndefined();
    expect(dirs.unknown()).toEqual(['studio/завод']);
  });

  it('вложенная цель — по полному имени; закрыли или ошиблись — работа её внешней', () => {
    const [site, menu] = [testUuid('site'), testUuid('menu')];
    const nested = new ProjectDirs(
      [{ dir: '/w/menu', project: 'studio/Сайт/Меню/Цены' }],
      [
        { projectId: site, address: 'studio/Сайт' },
        { projectId: menu, address: 'studio/Сайт/Меню' },
      ],
    );
    expect(nested.projectNamed('studio/сайт/меню')).toBe(menu);
    expect(nested.projectNamed('studio/Сайт/Меню/Цены')).toBe(menu);
    expect(nested.projectNamed('studio/Сайт/Каталог/Цены')).toBe(site);
    // Короче «компании/проекта» не ищут: чужой проект полисом не подменяют.
    expect(nested.projectNamed('studio/Завод/Меню')).toBeUndefined();
    expect(nested.projectNamed('studio')).toBeUndefined();
    expect(nested.projectOf(nested.placeOf('/w/menu/a.ts'))).toBe(menu);
    // Имя в настройке пора поправить, хотя работа и не пропала.
    expect(nested.unknown()).toEqual(['studio/Сайт/Меню/Цены']);
  });
});

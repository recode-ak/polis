import { describe, expect, it } from 'bun:test';
import { testUuid } from 'dmg-core/testing';
import { PROJECT_NAMES } from '../testing';
import { ProjectDirs } from './project-dirs';

const POLIS = testUuid('polis');
const SCHOOL = testUuid('school');
/** Миг хода; важен только идущим вложенным. */
const AT = 1_000;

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
const projectAt = (path: string) => dirs.projectOf(dirs.placeOf(path, AT));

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
      expect(dirs.placeOf(path, AT)).not.toBeNull();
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
      expect(dirs.placeOf(path, AT)).toBeNull();
    }
    expect(projectAt('/home/ann/.work/polis/a.ts')).toBe(POLIS);
    expect(dirs.projectOf(null)).toBeUndefined();
  });

  it('проект по имени: регистр и лишние пробелы не в счёт; неизвестные названы по разу', () => {
    expect(dirs.projectNamed(' Studio/ПОЛИС ', AT)).toBe(POLIS);
    expect(dirs.projectNamed('studio/завод', AT)).toBeUndefined();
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
    expect(nested.projectNamed('studio/сайт/меню', AT)).toBe(menu);
    expect(nested.projectNamed('studio/Сайт/Меню/Цены', AT)).toBe(menu);
    expect(nested.projectNamed('studio/Сайт/Каталог/Цены', AT)).toBe(site);
    // Короче «компании/проекта» не ищут: чужой проект полисом не подменяют.
    expect(nested.projectNamed('studio/Завод/Меню', AT)).toBeUndefined();
    expect(nested.projectNamed('studio', AT)).toBeUndefined();
    expect(nested.projectOf(nested.placeOf('/w/menu/a.ts', AT))).toBe(menu);
    // Имя в настройке пора поправить, хотя работа и не пропала.
    expect(nested.unknown()).toEqual(['studio/Сайт/Меню/Цены']);
  });

  it.each(PROJECT_NAMES)('узнаёт проект по имени: %s', (_, open, name, is) => {
    const named = new ProjectDirs([], open);
    const id = named.isKnown(name) ? named.projectNamed(name, AT) : undefined;
    expect(open.find(({ projectId }) => projectId === id)?.address).toBe(is);
  });

  it('закрытая вложенная переименованной — её внешней; подошли двое — ничья', () => {
    const [site, menu] = [testUuid('site'), testUuid('menu')];
    const studio = ['Мастерская', 'studio'];
    const SITE = {
      ...{ projectId: site, address: 'Мастерская/Витрина' },
      names: [studio, ['Витрина', 'Сайт']],
    };
    const MENU = {
      ...{ projectId: menu, address: 'Мастерская/Витрина/Блюда' },
      names: [...SITE.names, ['Блюда', 'Меню']],
    };
    const dir = { dir: '/w/menu', project: 'studio/Сайт/Меню/Цены' };
    const renamed = new ProjectDirs([dir], [SITE, MENU]);
    expect(renamed.projectNamed(dir.project, AT)).toBe(menu);
    expect(renamed.projectNamed('studio/Сайт/Каталог', AT)).toBe(site);
    expect(renamed.projectOf(renamed.placeOf('/w/menu/a', AT))).toBe(menu);
    expect(renamed.unknown()).toEqual([dir.project]);

    const other = { ...SITE, projectId: SCHOOL, address: 'Дом/Витрина' };
    const two = new ProjectDirs([dir], [SITE, other]);
    expect(two.projectNamed('studio/Сайт', AT)).toBeUndefined();
    expect(two.projectNamed(dir.project, AT)).toBeUndefined();
    expect(two.projectNamed('дом/витрина', AT)).toBe(SCHOOL);
  });

  describe('внутри идёт вложенная', () => {
    const [site, menu, price] = ['site', 'menu', 'price'].map(testUuid) as [
      string,
      string,
      string,
    ];
    const SITE = { projectId: site, address: 'studio/Сайт' };
    const MENU = {
      ...{ projectId: menu, address: 'studio/Сайт/Меню', goalId: site },
      aloneSince: AT - 1,
    };
    const PRICE = {
      ...{ projectId: price, address: 'studio/Сайт/Меню/Цены', goalId: menu },
      aloneSince: AT - 1,
    };
    type Open = ConstructorParameters<typeof ProjectDirs>[1];
    /** Чья работа, если назвали так: записью и каталогом — одинаково. */
    const owner = (open: Open, project = 'studio/Сайт', at = AT) => {
      const named = new ProjectDirs([{ dir: '/w/site', project }], open);
      const byDir = named.projectOf(named.placeOf('/w/site/a.ts', at));
      expect(named.projectNamed(project, at)).toBe(byDir);
      return byDir;
    };

    it('ровно одна — работа её, и так до самой глубокой', () => {
      expect(owner([SITE, MENU])).toBe(menu);
      expect(owner([SITE, MENU, PRICE])).toBe(price);
      expect(owner([SITE, MENU, PRICE], 'studio/Сайт/Меню')).toBe(price);
    });

    it('ни одной — самой названной; одна идёт, другая впереди — той, что идёт', () => {
      const { aloneSince: _, ...waits } = MENU;
      const next = { ...waits, projectId: price, address: 'studio/Сайт/Цены' };
      expect(owner([SITE, waits])).toBe(site);
      // Внутри не начатой не ищут, хоть там и идёт.
      expect(owner([SITE, waits, PRICE])).toBe(site);
      expect(owner([SITE, next, MENU])).toBe(menu);
    });

    it('одна — не раньше хода: самой названной', () => {
      expect(owner([SITE, MENU], 'studio/Сайт', AT - 1)).toBe(site);
    });

    it('в имени цели опечатка — внешней, а не той, что идёт', () => {
      expect(owner([SITE, MENU], 'studio/Сайт/Мею')).toBe(site);
      expect(owner([SITE, MENU, PRICE], 'studio/Сайт/Меню/Цена')).toBe(menu);
    });

    it('названную цель закрыли — внешней, а не той, что идёт', () => {
      const done = 'studio/Сайт/Каталог';
      const catalog = { projectId: price, address: done, goalId: site };
      expect(owner([SITE, MENU, catalog], done)).toBe(price);
      expect(owner([SITE, MENU], done)).toBe(site);
    });
  });
});

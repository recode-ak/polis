import { ComparedName } from '@polis/kernel';
import type { Timestamp } from 'dmg-core';

/** Каталог на машине человека и проект, который ему назвали. */
type NamedDir = { readonly dir: string; readonly project: string };

/** Открытый проект и как его называют: «компания/проект», вложенную цель — «компания/проект/цель». */
type OpenProject = {
  readonly projectId: string;
  readonly address: string;
  /** Прямая внешняя вложенной. */
  readonly goalId?: string;
  /** Вложенная в работе — с какого мига. */
  readonly runningSince?: Timestamp;
};

/** Проект по имени; `exact` — нашлось само имя, а не внешняя вместо него. */
type Found = { readonly projectId: string; readonly exact: boolean };

/** Место всей чужой работы: где она шла, polis не знает и не хранит. */
const ALIEN = 'чужое';

/** Служебное: временные файлы и настройки в доме человека — ничья работа. */
const SERVICE =
  /^(?:\/tmp|(?:\/(?:home|Users)\/[^/]+|\/root)\/\.[^/]+)(?:\/|$)/;

/**
 * Где на машине человека какой проект. Место — проект polis, чужая работа или
 * никакое: чужая весит в ходе сама, служебное — нет.
 */
export class ProjectDirs {
  /** Вложенный каталог раньше того, в котором лежит. */
  private readonly roots: readonly {
    readonly dir: string;
    readonly found: Found | undefined;
  }[];

  constructor(
    private readonly dirs: readonly NamedDir[],
    private readonly open: readonly OpenProject[],
  ) {
    this.roots = dirs
      .map(({ dir, project }) => ({
        dir: dir.replace(/\/$/, ''),
        found: this.found(project),
      }))
      .sort((a, b) => b.dir.length - a.dir.length);
  }

  /** Место пути в этот миг; `null` — служебный или никакой. */
  placeOf(path: string, at: Timestamp): string | null {
    const root = this.roots.find(
      ({ dir }) => path === dir || path.startsWith(`${dir}/`),
    );
    if (root) return this.ownerOf(root.found, at) ?? ALIEN;
    return path === '' || SERVICE.test(path) ? null : ALIEN;
  }

  /** Проект этого места; чужое, никакое или уже не открытый — `undefined`. */
  projectOf(place: string | null): string | undefined {
    return this.open.find(({ projectId }) => projectId === place)?.projectId;
  }

  /**
   * Чья работа, если назвали так: внутри названного идёт ровно одна вложенная,
   * и начали её раньше, — её. Вложенной с таким именем нет — закрыли или
   * ошиблись — её внешней, а не той, что идёт: о чём речь, polis не знает.
   */
  projectNamed(name: string, at: Timestamp): string | undefined {
    return this.ownerOf(this.found(name), at);
  }

  /** Имена каталогов, которых среди открытых проектов нет: их пора поправить. */
  unknown(): readonly string[] {
    const names = new Set(this.dirs.map(({ project }) => project));
    return [...names].filter((name) => !this.isKnown(name));
  }

  /** Есть ли открытый проект ровно с этим именем. */
  isKnown(name: string): boolean {
    return this.exactly(name) !== undefined;
  }

  private ownerOf(found: Found | undefined, at: Timestamp): string | undefined {
    return found?.exact
      ? this.runningIn(found.projectId, at)
      : found?.projectId;
  }

  /** Самая глубокая из идущих внутри, пока на каждом уровне она одна. */
  private runningIn(projectId: string, at: Timestamp): string {
    const [only, another] = this.open.filter(
      (one) => one.goalId === projectId && one.runningSince !== undefined,
    );
    if (!only || another || (only.runningSince ?? at) >= at) return projectId;
    return this.runningIn(only.projectId, at);
  }

  private found(name: string): Found | undefined {
    const projectId = this.exactly(name);
    if (projectId) return { projectId, exact: true };
    const parts = name.split('/');
    if (parts.length <= 2) return undefined;
    const outer = this.found(parts.slice(0, -1).join('/'));
    return outer && { ...outer, exact: false };
  }

  private exactly(name: string): string | undefined {
    const wanted = new ComparedName(name);
    return this.open.find(({ address }) => wanted.isSame(address))?.projectId;
  }
}

import { ComparedName } from '@polis/kernel';
import type { Timestamp } from 'dmg-core';

/** Каталог на машине человека и проект, который ему назвали. */
type NamedDir = { readonly dir: string; readonly project: string };

/** Открытый проект и как его называют: «компания/проект», вложенную цель — «компания/проект/цель». */
type OpenProject = {
  readonly projectId: string;
  readonly address: string;
  /** По уровням адреса — нынешнее имя и прежние; нет — имён не меняли. */
  readonly names?: readonly (readonly string[])[];
  /** Прямая внешняя вложенной. */
  readonly goalId?: string;
  /** С какого мига вложенная идёт одна; рядом идёт другая — нет. */
  readonly aloneSince?: Timestamp;
};

/** Проект по имени; `exact` — нашлось само имя, а не внешняя вместо него. */
type Found = { readonly projectId: string; readonly exact: boolean };

/**
 * Что в адресе остаётся после этих имён, по одному с уровня; пусто — адрес
 * кончился. Имя бывает и с «/», поэтому адрес не режут, а ведут по именам.
 */
function restsAfter(
  path: string,
  [names, ...inner]: readonly (readonly string[])[],
): readonly string[] {
  if (!names) return [path];
  return names.flatMap((name) => {
    const { key } = new ComparedName(name);
    const rest = path.slice(key.length + 1);
    const isHere = path.startsWith(`/${key}`) && /^(?:\/|$)/.test(rest);
    return isHere ? restsAfter(rest, inner) : [];
  });
}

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
   * Чья работа, если назвали так: внутри названного к этому мигу шла ровно одна
   * вложенная — её. Вложенной с таким именем нет — закрыли или
   * ошиблись — её внешней, а не той, что идёт: о чём речь, polis не знает.
   */
  projectNamed(name: string, at: Timestamp): string | undefined {
    return this.ownerOf(this.found(name), at);
  }

  /** Имена каталогов, по которым открытый проект не узнать: их пора поправить. */
  unknown(): readonly string[] {
    const names = new Set(this.dirs.map(({ project }) => project));
    return [...names].filter((name) => !this.isKnown(name));
  }

  /** Узнаётся ли по этому имени открытый проект, а не внешняя вместо него. */
  isKnown(name: string): boolean {
    return this.found(name)?.exact === true;
  }

  private ownerOf(found: Found | undefined, at: Timestamp): string | undefined {
    return found?.exact
      ? this.runningIn(found.projectId, at)
      : found?.projectId;
  }

  /** Самая глубокая из идущих внутри, пока на каждом уровне она одна. */
  private runningIn(projectId: string, at: Timestamp): string {
    const only = this.open.find(
      ({ goalId, aloneSince = at }) => goalId === projectId && aloneSince < at,
    );
    return only ? this.runningIn(only.projectId, at) : projectId;
  }

  /**
   * Проект с этим именем, а нет его — самая глубокая из внешних. Нынешнее имя
   * сильнее прежнего; подошли по прежним двое — не угадываем.
   */
  private found(name: string): Found | undefined {
    const path = `/${new ComparedName(name).key}`;
    const fits = this.open.flatMap(({ projectId, address, names = [] }) => {
      const now = restsAfter(path, [[address]]);
      const former = names.length > 0 ? restsAfter(path, names) : [];
      return [
        ...now.map((rest) => ({ projectId, rest, isNow: true })),
        ...former.map((rest) => ({ projectId, rest, isNow: false })),
      ];
    });
    const left = Math.min(...fits.map(({ rest }) => rest.length));
    const nearest = fits.filter(({ rest }) => rest.length === left);
    const now = nearest.find(({ isNow }) => isNow);
    const ids = new Set(nearest.map(({ projectId }) => projectId));
    const [only] = ids;
    const projectId = now?.projectId ?? (ids.size === 1 ? only : undefined);
    return projectId === undefined
      ? undefined
      : { projectId, exact: left === 0 };
  }
}

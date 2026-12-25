import { ComparedName } from '@polis/kernel';

/** Каталог на машине человека и проект, который ему назвали. */
type NamedDir = { readonly dir: string; readonly project: string };

/** Открытый проект и как его называют: «компания/проект». */
type OpenProject = { readonly projectId: string; readonly address: string };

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
  private readonly roots: readonly { dir: string; place: string }[];

  constructor(
    private readonly dirs: readonly NamedDir[],
    private readonly open: readonly OpenProject[],
  ) {
    this.roots = dirs
      .map(({ dir, project }) => ({
        dir: dir.replace(/\/$/, ''),
        place: this.projectNamed(project) ?? ALIEN,
      }))
      .sort((a, b) => b.dir.length - a.dir.length);
  }

  /** Место пути; `null` — служебный или никакой. */
  placeOf(path: string): string | null {
    const root = this.roots.find(
      ({ dir }) => path === dir || path.startsWith(`${dir}/`),
    );
    if (root) return root.place;
    return path === '' || SERVICE.test(path) ? null : ALIEN;
  }

  /** Проект этого места; чужое, никакое или уже не открытый — `undefined`. */
  projectOf(place: string | null): string | undefined {
    return this.open.find(({ projectId }) => projectId === place)?.projectId;
  }

  /** Открытый проект с этим именем. */
  projectNamed(name: string): string | undefined {
    const wanted = new ComparedName(name);
    return this.open.find(({ address }) => wanted.isSame(address))?.projectId;
  }

  /** Имена каталогов, которых среди открытых проектов нет. */
  unknown(): readonly string[] {
    const names = new Set(this.dirs.map(({ project }) => project));
    return [...names].filter((name) => this.projectNamed(name) === undefined);
  }
}

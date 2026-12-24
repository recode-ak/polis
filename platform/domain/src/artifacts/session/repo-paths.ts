/** Адрес, который назвали, и открытый проект, чей он. */
type RepoProject = { readonly repo: string; readonly projectId: string };

/** Репозиторий на машине человека; без адреса — пустая строка. */
type RepoDir = { readonly dir: string; readonly repo: string };

type Root = {
  readonly dir: string;
  readonly place: string;
};

/**
 * Где на машине человека какой репозиторий. Место — проект polis или чужой
 * репозиторий: чужих различаем, чтобы их работа весила сама по себе.
 */
export class RepoPaths {
  /** Вложенный репозиторий раньше того, в котором лежит. */
  private readonly roots: readonly Root[];
  private readonly projects: ReadonlySet<string>;

  constructor(repos: readonly RepoDir[], projects: readonly RepoProject[]) {
    const owners = new Map(projects.map((p) => [p.repo, p.projectId]));
    this.projects = new Set(owners.values());
    this.roots = repos
      .map(({ dir: said, repo }) => {
        const dir = said.replace(/\/$/, '');
        return { dir, place: owners.get(repo) ?? (repo || dir) };
      })
      .sort((a, b) => b.dir.length - a.dir.length);
  }

  /** Место пути; `null` — он вне названных репозиториев. */
  placeOf(path: string): string | null {
    const root = this.roots.find(
      ({ dir }) => path === dir || path.startsWith(`${dir}/`),
    );
    return root?.place ?? null;
  }

  /** Проект этого места; чужое или никакое — `undefined`. */
  projectOf(place: string | null): string | undefined {
    return place !== null && this.projects.has(place) ? place : undefined;
  }
}

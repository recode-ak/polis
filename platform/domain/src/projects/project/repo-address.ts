/** Адрес, как его записали: хост и путь порознь. */
type HostAndPath = { readonly host: string; readonly path: string };

/** `https://`, `http://` и `ssh://`; другой схемы адрес репозитория не знает. */
const SCHEME = /^(https?|ssh):\/\//i;

/** `git@хост:путь` — порта в такой записи нет. */
const WITH_COLON = /^git@([^/:@]+):(.+)$/;

/** `хост/путь`: порт отбрасывается, `git@` бывает только у ssh. */
const WITH_SLASH = /^(git@)?([^/:@]+)(?::\d+)?\/(.+)$/;

/**
 * Часть хоста или пути. Без флагов `iu`: с ними за букву сошёл бы знак
 * Кельвина, а строчным он становится обычной «k».
 */
const PART = /^[A-Za-z0-9._~-]+$/;

/**
 * Адрес репозитория в одном виде — `github.com/recode-ak/polis`, как бы его ни
 * записали. Этот вид разбирается в себя же: показанный адрес можно назвать.
 */
export class RepoAddress {
  private constructor(readonly text: string) {}

  /** Не адрес, или в нём логин, пароль, токен — `undefined`. */
  static parse(said: string): RepoAddress | undefined {
    const written = RepoAddress.split(said);
    const host = written && RepoAddress.hostOf(written.host);
    const path = written && RepoAddress.pathOf(written.path);
    if (!host || !path) return undefined;
    // У github.com всегда владелец и имя: длиннее — ссылка внутрь репозитория.
    if (host === 'github.com' && path.length !== 2) return undefined;
    return new RepoAddress([host, ...path].join('/'));
  }

  private static split(said: string): HostAndPath | undefined {
    const [, colonHost, colonPath] = WITH_COLON.exec(said) ?? [];
    if (colonHost && colonPath) return { host: colonHost, path: colonPath };
    const scheme = SCHEME.exec(said)?.[1]?.toLowerCase();
    const [, login, host, path] =
      WITH_SLASH.exec(said.replace(SCHEME, '')) ?? [];
    if (!host || !path || (login && scheme !== 'ssh')) return undefined;
    return { host, path };
  }

  /** Хост без `www.`; ssh у GitHub бывает и на своём имени. */
  private static hostOf(said: string): string | undefined {
    if (!PART.test(said)) return undefined;
    const host = said.toLowerCase().replace(/^(www\.)+/, '');
    const labels = host.split('.');
    if (labels.length < 2 || labels.includes('')) return undefined;
    return host === 'ssh.github.com' ? 'github.com' : host;
  }

  /** Имена пути без хвостовых `/` и `.git`. */
  private static pathOf(said: string): readonly string[] | undefined {
    const names = said
      .replace(/\/$/, '')
      .replace(/(\.git)+$/i, '')
      .split('/');
    const named = names.every(
      (name) => PART.test(name) && name !== '.' && name !== '..',
    );
    return named ? names.map((name) => name.toLowerCase()) : undefined;
  }
}

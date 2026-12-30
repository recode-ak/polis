/** Открытый проект, каким его отдаёт `listOpenProjects`. */
export type NamedProject = {
  readonly projectId: string;
  readonly address: string;
  readonly names?: string[][];
};

/** По уровню адреса — нынешнее имя и прежние; не меняли — без них. */
const namedProject = (...names: string[][]): NamedProject => {
  const address = names.map(([now]) => now).join('/');
  const isRenamed = names.some(({ length }) => length > 1);
  return { projectId: address, address, ...(isRenamed && { names }) };
};

const STUDIO = ['Мастерская', 'studio', 'ателье'];
const SITE = namedProject(STUDIO, ['Витрина', 'Сайт']);
const MENU = namedProject(STUDIO, ['Витрина', 'Сайт'], ['Блюда', 'Меню']);

type Example = [
  about: string,
  open: NamedProject[],
  name: string,
  /** Адрес узнанного; никто — нет. */
  is: string | undefined,
];

/**
 * Как узнают проект по имени. Правило написано дважды: в `ProjectDirs` приёма и
 * в клиенте — он один файл без пакетов. Примеры проходят оба: разойдутся —
 * команда откажет, а приём работу возьмёт.
 */
export const PROJECT_NAMES: Example[] = [
  ['пробел у черты', [SITE, MENU], 'мастерская/ ВИТРИНА', undefined],
  ['нынешнее, регистр', [SITE, MENU], ' МАСТЕРСКАЯ/витрина ', SITE.address],
  ['сменил проект', [SITE, MENU], 'мастерская/сайт', SITE.address],
  ['сменила компания, дважды', [SITE], 'Ателье/Витрина', SITE.address],
  ['сменила внешняя', [SITE, MENU], 'Мастерская/Сайт/Блюда', MENU.address],
  ['сменили всё', [SITE, MENU], 'STUDIO/сайт/меню', MENU.address],
  ['невидимый знак', [SITE], 'studio/Са\u200bйт', SITE.address],
  ['знак пустым местом', [namedProject(['a'], ['б в'])], 'a/б\u2800в', 'a/б в'],
  ['опечатка', [SITE, MENU], 'studio/Сойт', undefined],
  ['часть имени', [SITE], 'studio/Сай', undefined],
  ['одна компания', [SITE], 'studio', undefined],
  ['закрытая вложенная', [SITE], 'studio/Сайт/Меню', undefined],
  [
    'нынешнее одного — прежнее другого, и стоит он раньше',
    [namedProject(['a'], ['Новый', 'Завод']), namedProject(['a'], ['Завод'])],
    ...(['a/завод', 'a/Завод'] as const),
  ],
  [
    'прежнее у двоих: не угадываем',
    [
      namedProject(['a', 'x'], ['Завод']),
      namedProject(['b', 'x'], ['Сад', 'Завод']),
    ],
    ...(['x/Завод', undefined] as const),
  ],
  [
    'косая черта в имени',
    [
      namedProject(['a/b', 'a'], ['Ввод/вывод', 'I/O']),
      namedProject(['a'], ['I']),
    ],
    ...(['a/i/o', 'a/b/Ввод/вывод'] as const),
  ],
  [
    'косая черта: имя короче не подходит, длиннее подходит',
    [namedProject(['a'], ['x', 'I', 'I/O'], ['d', 'c'])],
    ...(['a/I/O/c', 'a/x/d'] as const),
  ],
];

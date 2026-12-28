/** Длинные слова — с многоточием: сообщению есть предел, а целиком они в polis. */
export const clip = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;

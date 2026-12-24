import { ComparedName } from '@polis/kernel';
import type { Timestamp } from 'dmg-core';

/** За сколько времени модель видит прежние темы проекта: 14 дней. */
export const TOPICS_MS = 14 * 24 * 60 * 60_000;

/** Тема разобранного куска. */
export type ToldTopic = {
  readonly projectId: string;
  readonly topic: string;
  /** Когда её назвала модель. */
  readonly at: Timestamp;
};

/** Темы проекта, названные не раньше `since`: новые сверху, каждая один раз. */
export function pastTopics(
  sessions: readonly { told(): readonly ToldTopic[] }[],
  projectId: string,
  since: Timestamp,
): readonly string[] {
  const topics: string[] = [];
  const told = sessions
    .flatMap((session) => session.told())
    .filter((one) => one.projectId === projectId && one.at >= since)
    .toSorted((a, b) => b.at - a.at);
  for (const { topic } of told) {
    const name = new ComparedName(topic);
    if (!topics.some((known) => name.isSame(known))) topics.push(topic);
  }
  return topics;
}

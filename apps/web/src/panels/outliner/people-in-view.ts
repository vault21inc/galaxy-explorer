import { isHidden, spoilerKeys, type SpoilerPolicy, type ViewLocated } from '@ge/domain';

/**
 * Which of the universe's people a view's List names (D-65). The galaxy view names them all:
 * characters belong to the universe, and it's where a reader can find someone in no event yet.
 * A system or orbit view names only the people involved in its own events (its markers or
 * pins), so a new world with nothing on it lists nobody.
 *
 * A person is named when at least one of those involvements is visible under the reader's
 * spoiler policy: listing them while the event, its location or the involvement itself is a
 * hidden spoiler would give away what's hidden. The person's own spoiler flag doesn't count
 * here: a spoiler character is listed with their name blacked out, as everywhere else.
 */
export function peopleInView<P extends { id: string }>(
  people: readonly P[],
  /** The view's places and events; null for the galaxy view. */
  located: readonly ViewLocated[] | null,
  policy: SpoilerPolicy,
): readonly P[] {
  if (located === null) return people;
  const involved = new Set<string>();
  for (const item of located) {
    if (isHidden(item.isSpoiler, spoilerKeys.record(item.id), policy)) continue;
    if (isHidden(item.locationSpoiler, spoilerKeys.location(item.id), policy)) continue;
    for (const participant of item.participants) {
      if (isHidden(participant.isSpoiler, spoilerKeys.relation(participant.relationId), policy)) {
        continue;
      }
      involved.add(participant.characterId);
    }
  }
  return people.filter((person) => involved.has(person.id));
}

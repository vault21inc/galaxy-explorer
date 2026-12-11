import { schema, type Executor } from '@ge/db';
import type { ViewParticipant } from '@ge/domain';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { published } from './view-common.ts';
import type { Viewer } from './visibility.ts';

/**
 * The people of a view's events (D-65): each event's `participant` relations, so a system or
 * orbit view's List can name the people involved there, not the universe's whole cast. One
 * query for all the view's events, on the relations' `to` index.
 */

const { entities, entityRelations } = schema;

/** A pin or marker as its loader built it, before its people are added. */
interface Located {
  id: string;
  kind: 'place' | 'event';
}

export async function withParticipants<T extends Located>(
  ex: Executor,
  located: readonly T[],
  viewer: Viewer,
): Promise<(T & { participants: ViewParticipant[] })[]> {
  const eventIds = located.filter((item) => item.kind === 'event').map((item) => item.id);
  const rows =
    eventIds.length > 0
      ? await ex
          .select({
            relationId: entityRelations.id,
            eventId: entityRelations.toEntityId,
            characterId: entityRelations.fromEntityId,
            isSpoiler: entityRelations.isSpoiler,
          })
          .from(entityRelations)
          // A draft character stays out for readers, as in the event's own panel.
          .innerJoin(entities, eq(entities.id, entityRelations.fromEntityId))
          .where(
            and(
              eq(entityRelations.relationType, 'participant'),
              inArray(entityRelations.toEntityId, eventIds),
              published(viewer),
            ),
          )
          .orderBy(asc(entityRelations.sortKey), asc(entityRelations.id))
      : [];
  const byEvent = new Map<string, ViewParticipant[]>();
  for (const { eventId, ...participant } of rows) {
    const list = byEvent.get(eventId) ?? [];
    list.push(participant as ViewParticipant);
    byEvent.set(eventId, list);
  }
  return located.map((item) => ({ ...item, participants: byEvent.get(item.id) ?? [] }));
}

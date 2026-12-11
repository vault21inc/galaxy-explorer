import { HIDE_SPOILERS, SHOW_SPOILERS, spoilerKeys, type ViewLocated } from '@ge/domain';
import { describe, expect, it } from 'vitest';
import { peopleInView } from '../src/panels/outliner/people-in-view.ts';

/** Which people a view's List names (D-65). */

const cast = [{ id: 'eisenhorn' }, { id: 'ravenor' }, { id: 'kys' }];

const event = (id: string, people: [string, boolean][], extra: Partial<ViewLocated> = {}) =>
  ({
    id,
    kind: 'event',
    isSpoiler: false,
    locationSpoiler: false,
    participants: people.map(([characterId, isSpoiler]) => ({
      relationId: `${id}-${characterId}`,
      characterId,
      isSpoiler,
    })),
    ...extra,
  }) as ViewLocated;

const ids = (people: readonly { id: string }[]) => people.map((person) => person.id);

describe('peopleInView', () => {
  it('names the whole cast in the galaxy view', () => {
    expect(ids(peopleInView(cast, null, HIDE_SPOILERS))).toEqual(['eisenhorn', 'ravenor', 'kys']);
  });

  it('names nobody in a system or orbit view without events', () => {
    expect(peopleInView(cast, [], SHOW_SPOILERS)).toEqual([]);
  });

  it('names the people of the view’s events, each once, in the cast’s order', () => {
    const located = [
      event('siege', [
        ['ravenor', false],
        ['eisenhorn', false],
      ]),
      event('trial', [['eisenhorn', false]]),
      { ...event('hive', []), kind: 'place' } as ViewLocated,
    ];
    expect(ids(peopleInView(cast, located, HIDE_SPOILERS))).toEqual(['eisenhorn', 'ravenor']);
  });

  it('leaves out people whose only involvement here is a hidden spoiler', () => {
    const located = [
      event('siege', [
        ['eisenhorn', false],
        ['ravenor', true],
      ]),
      event('secret', [['kys', false]], { isSpoiler: true }),
      event('hidden-place', [['kys', false]], { locationSpoiler: true }),
    ];
    expect(ids(peopleInView(cast, located, HIDE_SPOILERS))).toEqual(['eisenhorn']);
    expect(ids(peopleInView(cast, located, SHOW_SPOILERS))).toEqual([
      'eisenhorn',
      'ravenor',
      'kys',
    ]);
  });

  it('names someone once their involvement is revealed by itself', () => {
    const located = [event('siege', [['ravenor', true]])];
    const policy = { showAll: false, revealed: new Set([spoilerKeys.relation('siege-ravenor')]) };
    expect(ids(peopleInView(cast, located, policy))).toEqual(['ravenor']);
  });
});

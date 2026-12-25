import { describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { changes, deletions, filters, messageActions, reads } from './support/address-probes';
import { REVIEWED } from './support/address-reviewed';
import { addressedIdsOf } from './support/write-routes';

/** "GET /api/students/:id" and "GET /api/students/{student}" are the same route. */
const shape = (method: string, path: string) =>
  `${method.toUpperCase()} ${path
    .split('?')[0]
    .replace(/\{\w+\}|:\w+/g, ':_')
    .replace(/(.)\/$/, '$1')}`;

/**
 * A route that takes an id in its address or its query string is called with the id of another
 * school (foreign-addressed-ids.test.ts), or listed in address-reviewed.ts with why it is safe.
 * One that is neither is a route nobody has looked at.
 */
describe('the ids that routes take in their address', () => {
  const probed = new Set([
    ...reads.map((path) => shape('get', path)),
    ...deletions.map((path) => shape('delete', path)),
    ...filters.map((path) => shape('get', path)),
    ...changes.map(([method, path]) => shape(method, path)),
    ...messageActions.map(([method, path]) =>
      shape(method, path.replace(/%\w\w/g, '').replace(/\/$/, '/:_')),
    ),
  ]);
  const reviewed = new Set(
    REVIEWED.map(([route]) => shape(route.split(' ')[0], route.split(' ')[1])),
  );
  const routes = [
    ...new Set(
      addressedIdsOf(createApp())
        // The campus is read by every route the same way, and tested with them all.
        .filter(({ where, field }) => !(where === 'query' && field === 'subSchoolId'))
        .map(({ route }) => shape(route.split(' ')[0], route.split(' ')[1])),
    ),
  ];

  it('are all probed or reviewed', () => {
    const left = routes.filter((route) => !probed.has(route) && !reviewed.has(route));

    expect(
      left,
      'These routes take an id in their address and nobody has decided about them. Add one to ' +
        'tests/security/support/address-probes.ts (called with an id of another school), or ' +
        'to address-reviewed.ts with why it is safe.',
    ).toEqual([]);
  });

  it('only review routes that still take one', () => {
    const present = new Set(routes);
    const stale = [...reviewed].filter((route) => !present.has(route));

    expect(stale, 'These are not routes with an id any more: remove them.').toEqual([]);
  });
});

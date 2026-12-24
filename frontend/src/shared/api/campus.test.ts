import { describe, expect, it } from 'vitest';
import { campusHeaderFor, campusOfPath } from './campus';

const ID = '4f33ec3a-5785-43ce-bfff-0d97b4e55dfa';

describe('the campus an address is in', () => {
  it('reads the campus of a page of a campus', () => {
    expect(campusOfPath(`/fr/sub-schools/${ID}/classes`)).toBe(ID);
    expect(campusOfPath(`/fr/sub-schools/${ID}`)).toBe(ID);
    expect(campusOfPath(`/fr/sub-schools/${ID}/students/new?x=1`)).toBe(ID);
  });

  it('gives the campus in lower case', () => {
    expect(campusOfPath(`/fr/sub-schools/${ID.toUpperCase()}/dashboard`)).toBe(ID);
  });

  it('finds none outside the pages of a campus', () => {
    expect(campusOfPath('/fr/login')).toBeNull();
    expect(campusOfPath('/fr/platform/signups')).toBeNull();
    expect(campusOfPath('/fr/sub-schools/not-a-campus/classes')).toBeNull();
    expect(campusOfPath(`/fr/classes/${ID}`)).toBeNull();
  });
});

describe('the header of a request', () => {
  it('names the campus on screen for the administrator', () => {
    expect(campusHeaderFor('admin', `/fr/sub-schools/${ID}/classes`)).toEqual({
      'X-Sub-School-Id': ID,
    });
  });

  it('sends nothing to the other roles, whose campus is the one of their account', () => {
    for (const role of ['director', 'secretary', 'teacher', 'student', 'parent', null]) {
      expect(campusHeaderFor(role, `/fr/sub-schools/${ID}/classes`)).toEqual({});
    }
  });

  it('sends nothing outside the pages of a campus', () => {
    expect(campusHeaderFor('admin', '/fr/login')).toEqual({});
  });
});

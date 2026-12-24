import { describe, expect, it } from 'vitest';
import type { Roster, RosterStudent } from '../model/types';
import { fillAll, GRADUATED, LEFT, planPromotion, UNDECIDED } from './decisions';

const student = (id: string, overrides: Partial<RosterStudent> = {}): RosterStudent => ({
  studentId: id,
  firstName: id,
  lastName: 'Kabila',
  gender: 'female',
  yearPercent: null,
  councilDecision: null,
  outcome: null,
  next: null,
  ...overrides,
});

const roster = (students: RosterStudent[], overrides: Partial<Roster> = {}): Roster => ({
  class: { id: 'c1', name: '1ère A' },
  suggestedClass: null,
  lastLevel: false,
  scale: { display: 'percent', passPercent: 50 },
  schoolYear: '2026-2027',
  nextSchoolYear: '2027-2028',
  students,
  ...overrides,
});

describe('what the page starts from for each student', () => {
  it('proposes the class of the next level when there is one', () => {
    const plan = planPromotion(
      roster([student('a'), student('b')], { suggestedClass: { id: 'c2', name: '2ème A' } }),
      {},
    );

    expect(plan.moves).toEqual([
      { studentId: 'a', toClassId: 'c2' },
      { studentId: 'b', toClassId: 'c2' },
    ]);
    expect(plan.departures).toEqual([]);
  });

  it('proposes graduating at the last level', () => {
    const plan = planPromotion(roster([student('a')], { lastLevel: true }), {});

    expect(plan.departures).toEqual([{ studentId: 'a', outcome: 'graduated' }]);
    expect(plan.moves).toEqual([]);
  });

  it('decides nothing when no class follows and it is not the last level', () => {
    const plan = planPromotion(roster([student('a'), student('b')]), {});

    expect(plan.decided).toEqual([]);
    expect(plan.moves).toEqual([]);
    expect(plan.departures).toEqual([]);
    expect(plan.open).toHaveLength(2);
  });

  it('prefers the class of the next level to graduating', () => {
    const plan = planPromotion(
      roster([student('a')], { suggestedClass: { id: 'c2', name: '2ème A' }, lastLevel: true }),
      {},
    );

    expect(plan.moves).toEqual([{ studentId: 'a', toClassId: 'c2' }]);
  });

  it('has nothing to decide before the list is loaded', () => {
    const plan = planPromotion(undefined, {});

    expect(plan.open).toEqual([]);
    expect(plan.moves).toEqual([]);
    expect(plan.departures).toEqual([]);
  });
});

describe('what the director chose', () => {
  const next = { suggestedClass: { id: 'c2', name: '2ème A' } };

  it('overrides the proposal, student by student', () => {
    const plan = planPromotion(roster([student('a'), student('b'), student('c')], next), {
      a: 'c1',
      b: LEFT,
      c: UNDECIDED,
    });

    expect(plan.moves).toEqual([{ studentId: 'a', toClassId: 'c1' }]);
    expect(plan.departures).toEqual([{ studentId: 'b', outcome: 'left' }]);
    expect(plan.decided.map((s) => s.studentId)).toEqual(['a', 'b']);
  });

  it('tells a repeat from a move only by the class, so both are moves', () => {
    const plan = planPromotion(roster([student('a'), student('b')], next), {
      a: 'c1',
      b: 'c2',
    });

    expect(plan.moves).toEqual([
      { studentId: 'a', toClassId: 'c1' },
      { studentId: 'b', toClassId: 'c2' },
    ]);
  });

  it('reports the choice of a student, proposal included', () => {
    const plan = planPromotion(roster([student('a'), student('b')], next), { b: GRADUATED });

    expect(plan.choiceOf('a')).toBe('c2');
    expect(plan.choiceOf('b')).toBe(GRADUATED);
  });
});

describe('the students already settled', () => {
  const next = { suggestedClass: { id: 'c2', name: '2ème A' } };
  const placed = { enrollmentId: 'e', classId: 'c2', className: '2ème A' };

  it('are left out: placed for next year, graduated or gone', () => {
    const plan = planPromotion(
      roster(
        [
          student('placed', { next: placed }),
          student('graduated', { outcome: 'graduated' }),
          student('left', { outcome: 'left' }),
          student('open'),
        ],
        next,
      ),
      {},
    );

    expect(plan.open.map((s) => s.studentId)).toEqual(['open']);
    expect(plan.moves).toEqual([{ studentId: 'open', toClassId: 'c2' }]);
  });

  it('are still open when only moved up or repeated and not placed', () => {
    const plan = planPromotion(
      roster([student('a', { outcome: 'promoted' }), student('b', { outcome: 'repeated' })]),
      {},
    );

    expect(plan.open).toHaveLength(2);
  });

  it('leave nothing to decide when everyone is settled', () => {
    const plan = planPromotion(
      roster([student('a', { next: placed }), student('b', { outcome: 'left' })]),
      {},
    );

    expect(plan.open).toEqual([]);
    expect(plan.decided).toEqual([]);
  });
});

describe('putting everyone in one class', () => {
  it('chooses it for the students still open, and keeps the choices of nobody else', () => {
    const students = [
      student('a'),
      student('b', { outcome: 'left' }),
      student('c', { next: { enrollmentId: 'e', classId: 'c2', className: '2ème A' } }),
    ];
    const { open } = planPromotion(roster(students), {});

    expect(fillAll({ z: LEFT }, open, 'c3')).toEqual({ z: LEFT, a: 'c3' });
  });

  it('replaces what was chosen for an open student', () => {
    const { open } = planPromotion(roster([student('a')]), {});

    expect(fillAll({ a: LEFT }, open, 'c3')).toEqual({ a: 'c3' });
  });
});

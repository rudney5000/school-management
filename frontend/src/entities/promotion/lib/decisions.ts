import type { Roster, RosterStudent } from '../model/types';

/** Nothing is decided for the student yet: they are not in the request. */
export const UNDECIDED = 'undecided';
/** The other choices than a class: the student does not continue. */
export const GRADUATED = 'graduated';
export const LEFT = 'left';

/** A student already placed for next year, or already recorded as gone, is settled. */
export const isSettled = (student: Pick<RosterStudent, 'next' | 'outcome'>) =>
  Boolean(student.next) || student.outcome === 'graduated' || student.outcome === 'left';

/**
 * What the page sends for a class, from the list and from what the director chose. A student
 * nothing was chosen for starts from the class proposed for the next level, graduating at the last
 * level, or else nothing decided yet. Students already settled are left out.
 */
export function planPromotion(roster: Roster | undefined, choices: Record<string, string>) {
  const fallback = roster?.suggestedClass?.id ?? (roster?.lastLevel ? GRADUATED : UNDECIDED);
  const choiceOf = (studentId: string) => choices[studentId] ?? fallback;

  const open = (roster?.students ?? []).filter((student) => !isSettled(student));
  const decided = open.filter((student) => choiceOf(student.studentId) !== UNDECIDED);
  const isDeparture = (student: RosterStudent) => {
    const choice = choiceOf(student.studentId);
    return choice === GRADUATED || choice === LEFT;
  };

  return {
    open,
    decided,
    choiceOf,
    moves: decided
      .filter((student) => !isDeparture(student))
      .map((student) => ({ studentId: student.studentId, toClassId: choiceOf(student.studentId) })),
    departures: decided.filter(isDeparture).map((student) => ({
      studentId: student.studentId,
      outcome: choiceOf(student.studentId) as 'graduated' | 'left',
    })),
  };
}

/** Puts everyone who is not placed yet in the same class (the whole class moves up together). */
export const fillAll = (
  choices: Record<string, string>,
  open: Pick<RosterStudent, 'studentId'>[],
  toClassId: string,
): Record<string, string> => ({
  ...choices,
  ...Object.fromEntries(open.map((student) => [student.studentId, toClassId])),
});

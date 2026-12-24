export interface GroupFees {
  currency: string;
  due: number;
  received: number;
  balance: number;
  /** received / due in percent; null when nothing is due. */
  collectionRate: number | null;
}

/** One campus of the group, read over a school year. */
export interface GroupCampus {
  id: string;
  name: string;
  code: string;
  students: number;
  classes: number;
  teachers: number;
  /** Present and late marks out of all marks; null without a mark. */
  presenceRate: number | null;
  /** Mean year result of the graded students, in percent. */
  averagePercent: number | null;
  passRate: number | null;
  fees: GroupFees;
}

export interface GroupOverview {
  school: { id: string; name: string };
  schoolYear: string;
  campuses: GroupCampus[];
  totals: {
    campuses: number;
    students: number;
    classes: number;
    teachers: number;
    presenceRate: number | null;
    averagePercent: number | null;
    passRate: number | null;
    /** One line per currency: the campuses of a group may not count in the same one. */
    fees: GroupFees[];
  };
}

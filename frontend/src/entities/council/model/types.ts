/** What the class council decided about a student for a term. */
export interface CouncilDecision {
  studentId: string;
  /** As the school writes it: it is printed on the report card as it stands. */
  decision: string;
  remark: string | null;
  /** The honour of the term, as the school writes it. */
  distinction: string | null;
  /** The conduct of the term, as the council counted it. */
  warnings: number;
  reprimands: number;
  exclusionDays: number;
  decidedAt: string;
}

export interface SetDecisionDto {
  /** Empty, with an empty remark, takes the decision away. */
  decision: string;
  remark?: string;
  distinction?: string;
  warnings?: number;
  reprimands?: number;
  exclusionDays?: number;
}

/** What the class council decided about a student for a term. */
export interface CouncilDecision {
  studentId: string;
  /** As the school writes it: it is printed on the report card as it stands. */
  decision: string;
  remark: string | null;
  decidedAt: string;
}

export interface SetDecisionDto {
  /** Empty, with an empty remark, takes the decision away. */
  decision: string;
  remark?: string;
}

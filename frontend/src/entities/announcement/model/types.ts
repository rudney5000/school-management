/** A notice for the whole school (no classes) or for some classes. */
export interface Announcement {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  /** Written by the account that reads it: it can take it back. */
  mine: boolean;
  author: string;
  classes: { id: string; name: string }[];
}

/** Whom an author may write to. */
export interface AnnouncementAudiences {
  /** The whole school: the direction only. */
  wholeSchool: boolean;
  classes: { id: string; name: string }[];
}

export interface CreateAnnouncementDto {
  title: string;
  body: string;
  /** None is the whole school. */
  classIds: string[];
}

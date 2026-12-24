export interface AppNotification {
  id: string;
  type:
    | 'document_requested'
    | 'document_ready'
    | 'document_refused'
    | 'director_change'
    | 'director_warning'
    | 'change_request_waiting'
    | 'change_request_decided'
    | 'report_received'
    | 'announcement_published';
  /** What happened; the sentence is written here, in the reader's language. */
  params: Record<string, string>;
  subSchoolId: string;
  readAt: string | null;
  createdAt: string;
}

export interface Inbox {
  unread: number;
  items: AppNotification[];
}

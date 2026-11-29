export type DocumentRequestStatus = 'pending' | 'issued' | 'rejected' | 'cancelled';

export interface DocumentRequest {
  id: string;
  studentId: string;
  studentName: string;
  templateId: string;
  /** The name of the template asked for. */
  title: string;
  documentType: 'bulletin' | 'free';
  academicPeriodId: string | null;
  periodName: string | null;
  note: string | null;
  status: DocumentRequestStatus;
  createdAt: string;
  handledAt: string | null;
  rejectionReason: string | null;
  /** The document to download; null before it is issued, or once revoked. */
  documentId: string | null;
  documentNumber: string | null;
}

/** As the school sees it. */
export interface SchoolDocumentRequest extends DocumentRequest {
  /** Report cards only: the class to issue it for. */
  classId: string | null;
}

export interface RequestableTemplate {
  id: string;
  name: string;
  documentType: 'bulletin' | 'free';
}

/** What a student, or a parent for one child, may ask for. */
export interface RequestOption {
  studentId: string;
  studentName: string;
  templates: RequestableTemplate[];
  periods: Array<{ id: string; name: string }>;
}

export interface AskDocumentDto {
  studentId: string;
  templateId: string;
  academicPeriodId?: string;
  note?: string;
}

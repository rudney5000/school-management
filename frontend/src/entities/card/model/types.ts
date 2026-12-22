/** A student's card for the school year, as the cards page lists it. */
export interface CardStudent {
  studentId: string;
  firstName: string;
  lastName: string;
  /** The enrolment file holds a validated photo. */
  hasPhoto: boolean;
  /** The card the student holds this school year, or null when none was printed. */
  card: { id: string; number: string; issuedAt: string } | null;
}

export interface ClassCards {
  class: { id: string; name: string };
  /** `2026-2027` */
  schoolYear: string;
  students: CardStudent[];
}

/** A card ready to print: what it shows, and the QR code of its check page. */
export interface PrintedCard {
  cardId: string;
  number: string;
  studentId: string;
  firstName: string;
  lastName: string;
  className: string | null;
  schoolYear: string;
  /** A small picture as a data URL, or null: the card then shows the initials. */
  photo: string | null;
  /** The QR code as a data URL. */
  qr: string;
}

export interface IssuedCards {
  schoolYear: string;
  cards: PrintedCard[];
}

/** What anyone who scans a card learns. */
export interface CardVerification {
  number: string;
  status: 'valid' | 'revoked' | 'expired';
  schoolName: string;
  schoolYear: string;
  /** Half hidden: `G*** M***`. */
  studentName: string;
  className: string | null;
}

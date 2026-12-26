declare global {
  namespace Express {
    type User = {
      id: string;
      email?: string;
      phone?: string;
      username?: string;
      role: string;
      schoolId: string;
      subSchoolId?: string;
    };

    /** A campus's own server, signed in with its server token (ADR-013). */
    type SchoolServer = {
      id: string;
      subSchoolId: string;
    };

    interface Request {
      user?: User;
      schoolServer?: SchoolServer;
    }
  }
}

export type UserRole =
  | 'super_admin'
  | 'admin'
  | 'director'
  | 'teacher'
  | 'parent'
  | 'student'
  | 'worker'
  | 'secretary'
  | 'treasurer';

export {};

export interface SubSchool {
  id: string;
  name: string;
  code: string;
  email?: string;
  phone?: string;
  address?: string;
  logo?: string;
  /** The school's own colour, `#rrggbb`; null or missing means the default blue. */
  themeColor?: string | null;
  schoolId: string;
  createdAt?: string;
  updatedAt?: string;
}

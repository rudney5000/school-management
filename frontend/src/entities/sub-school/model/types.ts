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
  /** When the logo was last set (epoch ms), or null: the address of its picture carries it. */
  logoVersion?: number | null;
  schoolId: string;
  createdAt?: string;
  updatedAt?: string;
}

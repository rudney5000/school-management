import type { PgTable } from 'drizzle-orm/pg-core';
import {
  cities,
  countries,
  departments,
  districts,
  documentFolders,
  documentPolicies,
  documentPolicyVersions,
  documentRequestableTemplates,
  documentTemplates,
  documentTemplateVersions,
  gradingScales,
  schools,
  subSchoolLogos,
  subSchools,
  templateAssets,
} from '@/db/schema';

/**
 * The places the cloud writes and a school's server only receives (ADR-011,
 * family 2). Each has a journal trigger (migration 0027).
 */
export const PLACE_TABLES: Record<string, PgTable> = {
  countries,
  departments,
  cities,
  districts,
  schools,
  sub_schools: subSchools,
};

/**
 * What the cloud writes about documents: belongs to the school group, and
 * either to all of its campuses or to one (`sub_school_id`). Journal triggers of
 * migration 0033. Their authors may be accounts that stay in the cloud, so those
 * columns carry no foreign key.
 */
export const GROUP_TABLES: Record<string, PgTable> = {
  document_folders: documentFolders,
  document_templates: documentTemplates,
  template_assets: templateAssets,
  document_policies: documentPolicies,
  grading_scales: gradingScales,
};

/** Versions belong to a template or a rule that arrived before them. */
export const VERSION_TABLES: Record<string, PgTable> = {
  document_template_versions: documentTemplateVersions,
  document_policy_versions: documentPolicyVersions,
};

/** What one campus lets families ask for, and its logo. */
export const CAMPUS_TABLES: Record<string, PgTable> = {
  document_requestable_templates: documentRequestableTemplates,
  sub_school_logos: subSchoolLogos,
};

export const REFERENCE_TABLES: Record<string, PgTable> = {
  ...PLACE_TABLES,
  ...GROUP_TABLES,
  ...VERSION_TABLES,
  ...CAMPUS_TABLES,
};

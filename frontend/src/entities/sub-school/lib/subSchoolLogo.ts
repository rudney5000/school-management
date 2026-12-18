import { apiBaseUrl } from '@shared/config/server';
import type { SubSchool } from '@entities/sub-school/model/types';

/**
 * The picture of a campus's logo, or undefined when it has none. The address carries the version,
 * so a new logo is a new address and the old one can be kept for good by the browser.
 */
export function subSchoolLogoUrl(
  subSchool: Pick<SubSchool, 'id' | 'logo' | 'logoVersion'> | undefined | null,
): string | undefined {
  if (!subSchool) return undefined;
  if (subSchool.logoVersion) {
    return `${apiBaseUrl()}/sub-schools/${subSchool.id}/logo?v=${subSchool.logoVersion}`;
  }
  // A campus created with the address of a picture keeps showing it.
  return subSchool.logo || undefined;
}

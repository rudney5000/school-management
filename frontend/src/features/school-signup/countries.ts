import type { GradingChoice } from '@entities/school-signup';

/** ISO 3166-1 alpha-3 (what the API takes) to alpha-2 (what the browser can name). */
export const COUNTRIES: Record<string, string> = {
  COG: 'CG',
  COD: 'CD',
  CMR: 'CM',
  GAB: 'GA',
  CAF: 'CF',
  TCD: 'TD',
  CIV: 'CI',
  SEN: 'SN',
  BEN: 'BJ',
  TGO: 'TG',
  BFA: 'BF',
  MLI: 'ML',
  NER: 'NE',
  GIN: 'GN',
  AGO: 'AO',
  RWA: 'RW',
  BDI: 'BI',
  FRA: 'FR',
  BEL: 'BE',
  RUS: 'RU',
};

export const OTHER_COUNTRY = 'OTHER';

/**
 * The scale ticked beforehand. Only a suggestion, which the school confirms or
 * changes: countries left out get none, so nobody accepts a guess by mistake.
 */
export const SUGGESTED_GRADING: Record<string, GradingChoice> = {
  COD: 'percent',
  COG: 'french',
  CMR: 'french',
  GAB: 'french',
  CAF: 'french',
  TCD: 'french',
  CIV: 'french',
  SEN: 'french',
  BEN: 'french',
  TGO: 'french',
  BFA: 'french',
  MLI: 'french',
  NER: 'french',
  GIN: 'french',
  FRA: 'french',
};

export function countryName(code: string, locale: string): string {
  const alpha2 = COUNTRIES[code]!;
  try {
    return new Intl.DisplayNames([locale, 'fr'], { type: 'region' }).of(alpha2) ?? alpha2;
  } catch {
    return alpha2;
  }
}

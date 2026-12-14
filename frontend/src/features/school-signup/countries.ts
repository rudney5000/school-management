import type { GradingChoice } from '@entities/school-signup';

/** ISO 3166-1 alpha-3 (what the API takes) to alpha-2 (what the browser can name). */
export const COUNTRIES: Record<string, string> = {
  DZA: 'DZ',
  AGO: 'AO',
  BEN: 'BJ',
  BWA: 'BW',
  BFA: 'BF',
  BDI: 'BI',
  CPV: 'CV',
  CMR: 'CM',
  CAF: 'CF',
  TCD: 'TD',
  COM: 'KM',
  COG: 'CG',
  COD: 'CD',
  CIV: 'CI',
  DJI: 'DJ',
  EGY: 'EG',
  GNQ: 'GQ',
  ERI: 'ER',
  SWZ: 'SZ',
  ETH: 'ET',
  GAB: 'GA',
  GMB: 'GM',
  GHA: 'GH',
  GIN: 'GN',
  GNB: 'GW',
  KEN: 'KE',
  LSO: 'LS',
  LBR: 'LR',
  LBY: 'LY',
  MDG: 'MG',
  MWI: 'MW',
  MLI: 'ML',
  MRT: 'MR',
  MUS: 'MU',
  MAR: 'MA',
  MOZ: 'MZ',
  NAM: 'NA',
  NER: 'NE',
  NGA: 'NG',
  RWA: 'RW',
  STP: 'ST',
  SEN: 'SN',
  SYC: 'SC',
  SLE: 'SL',
  SOM: 'SO',
  ZAF: 'ZA',
  SSD: 'SS',
  SDN: 'SD',
  TZA: 'TZ',
  TGO: 'TG',
  TUN: 'TN',
  UGA: 'UG',
  ZMB: 'ZM',
  ZWE: 'ZW',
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

/** The countries of the list, in the order of their names in the reader's language. */
export const sortedCountries = (locale: string) =>
  Object.keys(COUNTRIES).sort((a, b) =>
    countryName(a, locale).localeCompare(countryName(b, locale), locale),
  );

export function countryName(code: string, locale: string): string {
  const alpha2 = COUNTRIES[code]!;
  try {
    return new Intl.DisplayNames([locale, 'fr'], { type: 'region' }).of(alpha2) ?? alpha2;
  } catch {
    return alpha2;
  }
}

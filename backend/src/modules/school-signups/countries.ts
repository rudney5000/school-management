/** The countries the sign-up form offers, by ISO 3166-1 alpha-3 code, as the seed names them. */
export const COUNTRY_NAMES: Record<string, string> = {
  COG: 'Congo',
  COD: 'République Démocratique du Congo',
  CMR: 'Cameroun',
  GAB: 'Gabon',
  CAF: 'République centrafricaine',
  TCD: 'Tchad',
  CIV: "Côte d'Ivoire",
  SEN: 'Sénégal',
  BEN: 'Bénin',
  TGO: 'Togo',
  BFA: 'Burkina Faso',
  MLI: 'Mali',
  NER: 'Niger',
  GIN: 'Guinée',
  AGO: 'Angola',
  RWA: 'Rwanda',
  BDI: 'Burundi',
  FRA: 'France',
  BEL: 'Belgique',
  RUS: 'Russie',
};

export const OTHER_COUNTRY = 'OTHER';

export const COUNTRY_CODES: [string, ...string[]] = [OTHER_COUNTRY, ...Object.keys(COUNTRY_NAMES)];

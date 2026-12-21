/**
 * What a school paper takes from its country, by ISO 3166-1 alpha-3 code: the
 * official name of the state, in French, and the currency as it is written.
 */
const PROFILES: Record<string, readonly [name: string, currency: string]> = {
  DZA: ['République algérienne démocratique et populaire', 'DA'],
  AGO: ["République d'Angola", 'Kz'],
  BEN: ['République du Bénin', 'FCFA'],
  BWA: ['République du Botswana', 'BWP'],
  BFA: ['Burkina Faso', 'FCFA'],
  BDI: ['République du Burundi', 'FBu'],
  CPV: ['République de Cabo Verde', 'CVE'],
  CMR: ['République du Cameroun', 'FCFA'],
  CAF: ['République centrafricaine', 'FCFA'],
  TCD: ['République du Tchad', 'FCFA'],
  COM: ['Union des Comores', 'KMF'],
  COG: ['République du Congo', 'FCFA'],
  COD: ['République démocratique du Congo', 'FC'],
  CIV: ["République de Côte d'Ivoire", 'FCFA'],
  DJI: ['République de Djibouti', 'FDJ'],
  EGY: ["République arabe d'Égypte", 'EGP'],
  GNQ: ['République de Guinée équatoriale', 'FCFA'],
  ERI: ["État d'Érythrée", 'ERN'],
  SWZ: ["Royaume d'Eswatini", 'SZL'],
  ETH: ["République fédérale démocratique d'Éthiopie", 'ETB'],
  GAB: ['République gabonaise', 'FCFA'],
  GMB: ['République de Gambie', 'GMD'],
  GHA: ['République du Ghana', 'GHS'],
  GIN: ['République de Guinée', 'GNF'],
  GNB: ['République de Guinée-Bissau', 'FCFA'],
  KEN: ['République du Kenya', 'KES'],
  LSO: ['Royaume du Lesotho', 'LSL'],
  LBR: ['République du Libéria', 'LRD'],
  LBY: ['État de Libye', 'LYD'],
  MDG: ['République de Madagascar', 'Ar'],
  MWI: ['République du Malawi', 'MWK'],
  MLI: ['République du Mali', 'FCFA'],
  MRT: ['République islamique de Mauritanie', 'MRU'],
  MUS: ['République de Maurice', 'MUR'],
  MAR: ['Royaume du Maroc', 'DH'],
  MOZ: ['République du Mozambique', 'MZN'],
  NAM: ['République de Namibie', 'NAD'],
  NER: ['République du Niger', 'FCFA'],
  NGA: ['République fédérale du Nigéria', 'NGN'],
  RWA: ['République du Rwanda', 'FRw'],
  STP: ['République démocratique de Sao Tomé-et-Principe', 'STN'],
  SEN: ['République du Sénégal', 'FCFA'],
  SYC: ['République des Seychelles', 'SCR'],
  SLE: ['République de Sierra Leone', 'SLE'],
  SOM: ['République fédérale de Somalie', 'SOS'],
  ZAF: ["République d'Afrique du Sud", 'ZAR'],
  SSD: ['République du Soudan du Sud', 'SSP'],
  SDN: ['République du Soudan', 'SDG'],
  TZA: ['République unie de Tanzanie', 'TZS'],
  TGO: ['République togolaise', 'FCFA'],
  TUN: ['République tunisienne', 'DT'],
  UGA: ["République de l'Ouganda", 'UGX'],
  ZMB: ['République de Zambie', 'ZMW'],
  ZWE: ['République du Zimbabwe', 'ZWG'],
  FRA: ['République française', '€'],
  BEL: ['Royaume de Belgique', '€'],
  RUS: ['Fédération de Russie', 'RUB'],
};

/**
 * The ministry in charge of schools, where its current title has been checked
 * (2026). Governments rename it: a school can also reword the line.
 */
const MINISTRIES: Record<string, string> = {
  COG: "Ministère de l'Enseignement Préscolaire, Primaire, Secondaire et de l'Alphabétisation",
  COD: "Ministère de l'Éducation Nationale et Nouvelle Citoyenneté",
};

const USUAL_MINISTRY = "Ministère de l'Éducation nationale";

/**
 * A country the list does not know keeps the name it was registered with, and
 * no currency: the school writes its own.
 */
export const countryProfile = (code: string, registeredName: string) => {
  const [country, currency] = PROFILES[code] ?? [registeredName, ''];
  return { country, currency, ministry: MINISTRIES[code] ?? USUAL_MINISTRY };
};

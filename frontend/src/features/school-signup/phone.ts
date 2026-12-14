import {
  AsYouType,
  getCountryCallingCode,
  getExampleNumber,
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js';
import examples from 'libphonenumber-js/examples.mobile.json';

/** The mask of a country's numbers. A number starting with `+` carries its own country. */
export const maskPhone = (value: string, country?: CountryCode) =>
  new AsYouType(country).input(value.replace(/[^\d+\s().-]/g, ''));

/** The number as the server keeps it, or null when it cannot be one. */
export function toE164(value: string, country?: CountryCode): string | null {
  const number = parsePhoneNumberFromString(value, country);
  return number?.isPossible() ? number.number : null;
}

export const callingCode = (country?: CountryCode) =>
  country ? `+${getCountryCallingCode(country)}` : undefined;

/** A number of the country written its way, to show what to type. */
export const phoneExample = (country?: CountryCode) =>
  country ? getExampleNumber(country, examples)?.formatNational() : '+…';

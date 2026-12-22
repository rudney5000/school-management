/** An amount as people write it in the school's language, followed by its currency. */
export function formatMoney(amount: number, currency: string, locale: string): string {
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(amount);
  return currency ? `${number} ${currency}` : number;
}

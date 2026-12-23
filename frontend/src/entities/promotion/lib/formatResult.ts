/** A result in the unit the school reads it in: `75 %`, or `15/20`. */
export function formatResult(percent: number, display: 'percent' | 'out_of_20'): string {
  const round = (value: number) => String(Math.round(value * 10) / 10);
  return display === 'out_of_20' ? `${round(percent / 5)}/20` : `${round(percent)} %`;
}

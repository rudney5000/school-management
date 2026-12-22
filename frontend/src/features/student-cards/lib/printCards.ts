import type { PrintedCard } from '@entities/card';

/** What the cards of a school look like: its name, its logo, and the colour of its band. */
export interface CardSchool {
  name: string;
  logoUrl?: string;
  /** The band behind the school's name, and the colour of the text on it. */
  band: string;
  onBand: string;
}

export interface CardLabels {
  title: string;
  class: string;
  schoolYear: string;
  number: string;
  sheet: string;
}

const escapeHtml = (text: string): string =>
  text.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!,
  );

const initials = (card: PrintedCard): string =>
  `${card.firstName[0] ?? ''}${card.lastName[0] ?? ''}`.toUpperCase();

function cardHtml(card: PrintedCard, school: CardSchool, labels: CardLabels): string {
  const photo = card.photo
    ? `<img class="photo" src="${escapeHtml(card.photo)}" alt="">`
    : `<div class="photo none">${escapeHtml(initials(card))}</div>`;
  const logo = school.logoUrl
    ? `<img class="logo" src="${escapeHtml(school.logoUrl)}" alt="">`
    : '';
  return `<article class="card">
  <header class="band">${logo}<div><div class="school">${escapeHtml(school.name)}</div><div class="kind">${escapeHtml(labels.title)}</div></div></header>
  <div class="body">
    ${photo}
    <div class="info">
      <div class="last">${escapeHtml(card.lastName)}</div>
      <div class="first">${escapeHtml(card.firstName)}</div>
      ${card.className ? `<div class="meta"><span>${escapeHtml(labels.class)}</span> ${escapeHtml(card.className)}</div>` : ''}
      <div class="meta"><span>${escapeHtml(labels.schoolYear)}</span> ${escapeHtml(card.schoolYear)}</div>
    </div>
    <div class="check"><img class="qr" src="${escapeHtml(card.qr)}" alt=""><div class="num">${escapeHtml(labels.number)} ${escapeHtml(card.number)}</div></div>
  </div>
</article>`;
}

/**
 * The cards as a page to print: credit-card size (85.6 × 54 mm), two to a row, eight to an A4
 * sheet, each one kept whole. Cut along the border.
 */
export function cardsHtml(cards: PrintedCard[], school: CardSchool, labels: CardLabels): string {
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>${escapeHtml(labels.sheet)}</title>
<style>
  @page { size: A4; margin: 10mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: 'Noto Sans', Arial, sans-serif; color: #111827; }
  .sheet { display: grid; grid-template-columns: repeat(2, 85.6mm); gap: 6mm 8mm; justify-content: center; }
  .card { width: 85.6mm; height: 54mm; border: 0.3mm solid #94a3b8; border-radius: 3mm; overflow: hidden; display: flex; flex-direction: column; break-inside: avoid; page-break-inside: avoid; background: #fff; }
  .band { background: ${school.band}; color: ${school.onBand}; padding: 1.8mm 3mm; display: flex; align-items: center; gap: 2mm; height: 11mm; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .logo { height: 8mm; width: auto; background: #fff; border-radius: 1mm; padding: 0.4mm; }
  .school { font-size: 8.5pt; font-weight: 700; line-height: 1.1; }
  .kind { font-size: 6.5pt; opacity: 0.9; text-transform: uppercase; letter-spacing: 0.06em; }
  .body { flex: 1; display: flex; gap: 3mm; padding: 2.5mm 3mm; min-height: 0; }
  .photo { width: 20mm; height: 26mm; border-radius: 1.5mm; object-fit: cover; flex: none; }
  .photo.none { background: #e2e8f0; color: #64748b; display: flex; align-items: center; justify-content: center; font-size: 16pt; font-weight: 700; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .info { flex: 1; min-width: 0; }
  .last { font-size: 9.5pt; font-weight: 700; text-transform: uppercase; line-height: 1.15; word-break: break-word; }
  .first { font-size: 9pt; margin-bottom: 1.5mm; word-break: break-word; }
  .meta { font-size: 7pt; color: #475569; margin-top: 0.6mm; }
  .meta span { color: #94a3b8; }
  .check { flex: none; width: 19mm; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; }
  .qr { width: 19mm; height: 19mm; }
  .num { font-size: 5.5pt; color: #475569; text-align: center; margin-top: 0.4mm; }
</style></head>
<body>
  <main class="sheet">
    ${cards.map((card) => cardHtml(card, school, labels)).join('\n')}
  </main>
  <script>window.addEventListener('load', function () { window.print(); });</script>
</body></html>`;
}

/** Opens the cards in a new window, ready to print; false when the browser blocked the window. */
export function printCards(cards: PrintedCard[], school: CardSchool, labels: CardLabels): boolean {
  const popup = window.open('', '_blank', 'width=900,height=1000');
  if (!popup) return false;
  popup.document.open();
  popup.document.write(cardsHtml(cards, school, labels));
  popup.document.close();
  return true;
}

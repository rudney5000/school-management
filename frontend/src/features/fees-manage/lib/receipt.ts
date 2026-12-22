export interface ReceiptData {
  schoolName: string;
  logoUrl?: string;
  studentName: string;
  className: string;
  /** What the payment pays: the months, already written. */
  months: string;
  /** Already written with its currency. */
  amount: string;
  balance: string;
  date: string;
  method: string;
  /** What a person quotes to find the payment again. */
  reference: string;
  note?: string;
}

export interface ReceiptLabels {
  title: string;
  reference: string;
  date: string;
  student: string;
  className: string;
  months: string;
  method: string;
  amount: string;
  balance: string;
  note: string;
  signature: string;
}

const escapeHtml = (text: string): string =>
  text.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!,
  );

/** The receipt as a page of its own, so that printing it takes nothing else of the screen. */
export function receiptHtml(data: ReceiptData, labels: ReceiptLabels): string {
  const row = (label: string, value: string) =>
    `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`;
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>${escapeHtml(labels.title)} ${escapeHtml(data.reference)}</title>
<style>
  body { font-family: 'Noto Sans', Arial, sans-serif; color: #1a1a1a; margin: 16mm; }
  header { display: flex; align-items: center; gap: 12px; border-bottom: 2px solid #1a1a1a; padding-bottom: 10px; }
  header img { height: 56px; width: auto; }
  h1 { font-size: 20px; margin: 0; }
  h2 { font-size: 15px; letter-spacing: .08em; text-transform: uppercase; margin: 22px 0 10px; }
  table { border-collapse: collapse; width: 100%; font-size: 14px; }
  th { text-align: left; width: 38%; padding: 7px 0; color: #4b5563; font-weight: 600; vertical-align: top; }
  td { padding: 7px 0; }
  tr { border-bottom: 1px solid #e5e7eb; }
  .amount td { font-size: 18px; font-weight: 700; }
  .sign { margin-top: 56px; text-align: right; font-size: 13px; color: #4b5563; }
</style></head>
<body>
  <header>${data.logoUrl ? `<img src="${escapeHtml(data.logoUrl)}" alt="">` : ''}<h1>${escapeHtml(data.schoolName)}</h1></header>
  <h2>${escapeHtml(labels.title)}</h2>
  <table>
    ${row(labels.reference, data.reference)}
    ${row(labels.date, data.date)}
    ${row(labels.student, data.studentName)}
    ${data.className ? row(labels.className, data.className) : ''}
    ${row(labels.months, data.months)}
    ${row(labels.method, data.method)}
    <tr class="amount"><th>${escapeHtml(labels.amount)}</th><td>${escapeHtml(data.amount)}</td></tr>
    ${row(labels.balance, data.balance)}
    ${data.note ? row(labels.note, data.note) : ''}
  </table>
  <p class="sign">${escapeHtml(labels.signature)}</p>
  <script>window.addEventListener('load', function () { window.print(); });</script>
</body></html>`;
}

/** Opens the receipt in a new window, ready to print or to save as a PDF. */
export function printReceipt(data: ReceiptData, labels: ReceiptLabels): boolean {
  const popup = window.open('', '_blank', 'width=800,height=900');
  if (!popup) return false;
  popup.document.open();
  popup.document.write(receiptHtml(data, labels));
  popup.document.close();
  return true;
}

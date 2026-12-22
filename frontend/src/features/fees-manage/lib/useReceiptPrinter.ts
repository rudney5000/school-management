import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import { useAppSelector } from '@shared/store/hooks';
import {
  formatMoney,
  formatMonth,
  YEAR,
  type FeeReceipt,
  type StudentAccount,
} from '@entities/fee';
import { subSchoolLogoUrl, useSubSchool } from '@entities/sub-school';
import { printReceipt } from './receipt';

/** What a receipt needs of a payment: those just taken and those on the account both have it. */
export type ReceiptSource = Pick<
  FeeReceipt,
  'id' | 'amount' | 'months' | 'paymentDate' | 'method' | 'description'
>;

/**
 * Prints the receipt of a payment, under the name and the logo of the school. `balance` is what is
 * left to pay at the time it is printed.
 */
export function useReceiptPrinter(subSchoolId?: string) {
  const { t, locale } = useTranslation();
  const schoolId = useAppSelector((state) => state.auth.schoolId);
  const { data: campus } = useSubSchool(subSchoolId, schoolId ?? undefined);

  return (account: StudentAccount, receipt: ReceiptSource, balance = account.balance) => {
    const money = (amount: number) => formatMoney(amount, account.currency, locale);
    const classNames = [...new Set(account.lines.map((line) => line.className))].join(', ');
    const opened = printReceipt(
      {
        schoolName: campus?.name ?? '',
        logoUrl: subSchoolLogoUrl(campus),
        studentName: `${account.student.firstName} ${account.student.lastName}`,
        className: classNames,
        months: receipt.months
          .map((month) =>
            month === YEAR ? t('fees.receipt.yearFees') : formatMonth(month, locale),
          )
          .join(', '),
        amount: money(receipt.amount),
        balance: money(balance),
        date: new Date(receipt.paymentDate).toLocaleDateString(locale),
        method: receipt.method ? t(`fees.methods.${receipt.method}`) : '—',
        reference: receipt.id.slice(0, 8).toUpperCase(),
        note: receipt.description ?? undefined,
      },
      {
        title: t('fees.receipt.title'),
        reference: t('fees.receipt.reference'),
        date: t('fees.receipt.date'),
        student: t('fees.receipt.student'),
        className: t('fees.receipt.class'),
        months: t('fees.receipt.months'),
        method: t('fees.receipt.method'),
        amount: t('fees.receipt.amount'),
        balance: t('fees.receipt.balance'),
        note: t('fees.receipt.note'),
        signature: t('fees.receipt.signature'),
      },
    );
    if (!opened) toast.error(t('fees.receipt.blocked'));
  };
}

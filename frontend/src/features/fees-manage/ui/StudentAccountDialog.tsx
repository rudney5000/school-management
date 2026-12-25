import { useState } from 'react';
import { useTranslation } from '@shared/lib';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Spinner,
} from '@/shared/ui';
import { useStudentAccount, type FeeReceipt, type StudentAccount } from '@entities/fee';
import { StudentAccountPanel } from './StudentAccountPanel';

/** A student's account in a window, opened from a list or from the search. */
export function StudentAccountDialog({
  studentId,
  canCollect,
  canManage,
  onClose,
  onCollect,
  onReceipt,
}: {
  studentId: string;
  canCollect: boolean;
  canManage: boolean;
  onClose: () => void;
  /** The currency the account was read in goes with it: money is taken in that one. */
  onCollect: (months: string[], currencyId?: string) => void;
  onReceipt: (account: StudentAccount, receipt: FeeReceipt) => void;
}) {
  const { t } = useTranslation();
  const [currencyId, setCurrencyId] = useState<string>();
  const { data: account, isLoading, isError } = useStudentAccount(studentId, currencyId);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {account
              ? `${account.student.firstName} ${account.student.lastName}`
              : t('fees.account.title')}
          </DialogTitle>
          <DialogDescription>{t('fees.account.title')}</DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="py-10 text-center">
            <Spinner />
          </div>
        ) : isError || !account ? (
          <p className="py-6 text-center text-sm text-destructive">{t('fees.loadFailed')}</p>
        ) : (
          <StudentAccountPanel
            account={account}
            canCollect={canCollect}
            canManage={canManage}
            onCollect={(months) => onCollect(months, account.currencyId ?? undefined)}
            onReceipt={(receipt) => onReceipt(account, receipt)}
            onCurrency={setCurrencyId}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

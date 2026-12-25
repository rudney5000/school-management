import { useState } from 'react';
import { useParams } from '@tanstack/react-router';
import { Wallet } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
} from '@/shared/ui';
import { StudentAccountPanel, useReceiptPrinter } from '@features/fees-manage';
import { useStudentAccount } from '@entities/fee';
import { useStudentsList } from '@entities/student';

/**
 * What a family owes, month by month, and the receipts of what it paid. A parent sees their
 * children, a student themselves; nothing here takes a payment: that is done at the school.
 */
export default function MyFeesPage() {
  const { subSchoolId } = useParams({ strict: false }) as { subSchoolId?: string };
  const { t } = useTranslation();
  const printReceipt = useReceiptPrinter(subSchoolId);

  const { data: students = [], isLoading } = useStudentsList(subSchoolId);
  const [chosen, setChosen] = useState<string>();
  const studentId = chosen ?? students[0]?.id;
  const [currencyId, setCurrencyId] = useState<string>();
  const {
    data: account,
    isLoading: loadingAccount,
    isError,
  } = useStudentAccount(studentId, currencyId);

  return (
    <div className="min-h-screen bg-secondary/40">
      <header className="sticky top-0 z-20 border-b bg-background">
        <div className="mx-auto flex h-16 max-w-3xl items-center gap-3 px-4 sm:px-6">
          <Wallet className="size-5 text-muted-foreground" aria-hidden />
          <h1 className="flex-1 text-lg font-bold tracking-tight sm:text-xl">{t('fees.title')}</h1>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <p className="text-sm text-muted-foreground">{t('myFees.subtitle')}</p>

        {isLoading ? (
          <div className="py-16 text-center">
            <Spinner />
          </div>
        ) : students.length === 0 ? (
          <p className="py-16 text-center text-sm text-muted-foreground">{t('myFees.noChild')}</p>
        ) : (
          <>
            {students.length > 1 && (
              <Select
                value={studentId}
                onValueChange={(id) => {
                  setChosen(id);
                  setCurrencyId(undefined);
                }}
              >
                <SelectTrigger
                  className="w-full bg-background sm:w-72"
                  aria-label={t('myFees.child')}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {students.map((student) => (
                    <SelectItem key={student.id} value={student.id}>
                      {student.firstName} {student.lastName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            {loadingAccount ? (
              <div className="py-16 text-center">
                <Spinner />
              </div>
            ) : isError || !account ? (
              <p className="py-10 text-center text-sm text-destructive">{t('fees.loadFailed')}</p>
            ) : (
              <section className="rounded-xl border bg-card p-4 sm:p-5">
                <h2 className="mb-4 font-semibold">
                  {account.student.firstName} {account.student.lastName}
                </h2>
                <StudentAccountPanel
                  account={account}
                  canCollect={false}
                  canManage={false}
                  onCollect={() => undefined}
                  onReceipt={(receipt) => printReceipt(account, receipt)}
                  onCurrency={setCurrencyId}
                />
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}

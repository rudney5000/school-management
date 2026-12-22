import { useTranslation } from '@shared/lib';
import { Badge } from '@/shared/ui';
import type { FeeStatus } from '@entities/fee';

const VARIANT = { paid: 'success', partial: 'blue', unpaid: 'destructive' } as const;

export function FeeStatusBadge({ status }: { status: FeeStatus }) {
  const { t } = useTranslation();
  return <Badge variant={VARIANT[status]}>{t(`fees.status.${status}`)}</Badge>;
}

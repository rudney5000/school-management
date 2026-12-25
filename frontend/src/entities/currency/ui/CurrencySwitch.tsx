import { useTranslation } from '@shared/lib';
import { Tabs, TabsList, TabsTrigger } from '@/shared/ui';
import type { CurrencyRef } from '@entities/currency/model/types';

/** The key of a currency in a switch: a school without a catalogue currency has the id null. */
export const currencyKey = (currency: { id: string | null }) => currency.id ?? 'own';

/**
 * Which currency an account or a list is read in. Amounts of two currencies are never added, so
 * a student who owes in two has one account for each. Nothing to choose with one: it hides.
 */
export function CurrencySwitch({
  currencies,
  value,
  onChange,
}: {
  currencies: CurrencyRef[];
  value: string | null;
  /** The id of the currency chosen; undefined for the school's own without a catalogue entry. */
  onChange: (currencyId: string | undefined) => void;
}) {
  const { t } = useTranslation();
  if (currencies.length < 2) return null;

  return (
    <Tabs value={value ?? 'own'} onValueChange={(key) => onChange(key === 'own' ? undefined : key)}>
      <TabsList aria-label={t('fees.currency.label')}>
        {currencies.map((currency) => (
          <TabsTrigger key={currencyKey(currency)} value={currencyKey(currency)}>
            {currency.code || currency.symbol}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

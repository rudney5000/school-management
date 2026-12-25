import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import {
  Badge,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DeleteAlert,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/ui';
import {
  useCountryCurrencies,
  useCreateCurrency,
  useCurrencies,
  useRemoveCurrency,
  useSetCountryCurrency,
  useUpdateCurrency,
  type Currency,
} from '@entities/currency';

/** The platform's catalogue: what a school can bill in. A currency is a row, not a release. */
export function CurrencyManager() {
  const { t } = useTranslation();
  const { data: currencies = [], isLoading, isError } = useCurrencies(true);
  const update = useUpdateCurrency();
  const remove = useRemoveCurrency();
  // `null` closed, `'new'` adding, a currency being changed.
  const [editing, setEditing] = useState<Currency | 'new' | null>(null);
  const [removing, setRemoving] = useState<Currency | null>(null);

  const toggle = (currency: Currency, isActive: boolean) =>
    update.mutate(
      { id: currency.id, input: { isActive } },
      { onError: (error) => toast.error(error.message) },
    );

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-muted-foreground">{t('platform.currencies.explain')}</p>
        <Button size="sm" onClick={() => setEditing('new')}>
          <Plus className="mr-1.5 size-4" aria-hidden />
          {t('platform.currencies.add')}
        </Button>
      </div>

      {isLoading && <Spinner />}
      {isError && <p className="text-sm text-destructive">{t('platform.currencies.loadFailed')}</p>}

      {!isLoading && !isError && (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('platform.currencies.code')}</TableHead>
                  <TableHead>{t('platform.currencies.name')}</TableHead>
                  <TableHead>{t('platform.currencies.symbol')}</TableHead>
                  <TableHead>{t('platform.currencies.offered')}</TableHead>
                  <TableHead className="w-24" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {currencies.map((currency) => (
                  <TableRow key={currency.id}>
                    <TableCell className="font-mono font-semibold">{currency.code}</TableCell>
                    <TableCell>{currency.name}</TableCell>
                    <TableCell>{currency.symbol}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={currency.isActive}
                          onCheckedChange={(checked) => toggle(currency, checked)}
                          aria-label={t('platform.currencies.offered')}
                        />
                        {!currency.isActive && (
                          <Badge variant="secondary">{t('platform.currencies.off')}</Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={t('platform.currencies.edit')}
                          onClick={() => setEditing(currency)}
                        >
                          <Pencil className="size-4" aria-hidden />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={t('platform.currencies.remove')}
                          onClick={() => setRemoving(currency)}
                        >
                          <Trash2 className="size-4" aria-hidden />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                {currencies.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center text-muted-foreground">
                      {t('platform.currencies.empty')}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <CountryCurrencies currencies={currencies} />

      {editing && (
        <CurrencyDialog
          // A new key per currency, so that the fields start from its values.
          key={editing === 'new' ? 'new' : editing.id}
          currency={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}

      <DeleteAlert
        isOpen={!!removing}
        isLoading={remove.isPending}
        onOpenChange={(open) => !open && setRemoving(null)}
        onClick={() =>
          removing &&
          remove.mutate(removing.id, {
            onSuccess: () => {
              toast.success(t('platform.currencies.removed'));
              setRemoving(null);
            },
            onError: (error) => {
              toast.error(error.message);
              setRemoving(null);
            },
          })
        }
      />
    </div>
  );
}

/** The currency a school of each country bills in until a fee line says another. */
const NONE = 'none';

function CountryCurrencies({ currencies }: { currencies: Currency[] }) {
  const { t } = useTranslation();
  const { data: countries = [], isLoading } = useCountryCurrencies();
  const set = useSetCountryCurrency();
  const offered = currencies.filter((currency) => currency.isActive);

  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-semibold">{t('platform.currencies.countriesTitle')}</h2>
        <p className="text-sm text-muted-foreground">{t('platform.currencies.countriesHelp')}</p>
      </div>
      {isLoading ? (
        <Spinner />
      ) : countries.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('platform.currencies.noCountry')}</p>
      ) : (
        <Card>
          <CardContent className="divide-y p-0">
            {countries.map((country) => (
              <div key={country.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span className="min-w-0 truncate text-sm">
                  {country.name} <span className="text-muted-foreground">· {country.code}</span>
                </span>
                <Select
                  value={country.currencyId ?? NONE}
                  disabled={set.isPending}
                  onValueChange={(value) =>
                    set.mutate(
                      { countryId: country.id, currencyId: value === NONE ? null : value },
                      {
                        onSuccess: () => toast.success(t('platform.currencies.countrySaved')),
                        onError: (error) => toast.error(error.message),
                      },
                    )
                  }
                >
                  <SelectTrigger
                    className="w-52"
                    aria-label={`${t('platform.currencies.defaultFor')} ${country.name}`}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>{t('platform.currencies.noDefault')}</SelectItem>
                    {offered.map((currency) => (
                      <SelectItem key={currency.id} value={currency.id}>
                        {currency.code} ({currency.symbol})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </section>
  );
}

function CurrencyDialog({ currency, onClose }: { currency: Currency | null; onClose: () => void }) {
  const { t } = useTranslation();
  const create = useCreateCurrency();
  const update = useUpdateCurrency();
  const [code, setCode] = useState(currency?.code ?? '');
  const [name, setName] = useState(currency?.name ?? '');
  const [symbol, setSymbol] = useState(currency?.symbol ?? '');

  const valid = /^[A-Za-z]{3}$/.test(code) && name.trim() !== '' && symbol.trim() !== '';
  const pending = create.isPending || update.isPending;

  const done = (message: string) => {
    toast.success(message);
    onClose();
  };
  const submit = () => {
    const fields = { name: name.trim(), symbol: symbol.trim() };
    const onError = (error: Error) => toast.error(error.message);
    if (currency) {
      update.mutate(
        { id: currency.id, input: fields },
        { onSuccess: () => done(t('platform.currencies.saved')), onError },
      );
    } else {
      create.mutate(
        { code: code.toUpperCase(), ...fields },
        { onSuccess: () => done(t('platform.currencies.created')), onError },
      );
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t(currency ? 'platform.currencies.edit' : 'platform.currencies.add')}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="currency-code">{t('platform.currencies.code')}</Label>
            <Input
              id="currency-code"
              value={code}
              maxLength={3}
              disabled={!!currency}
              placeholder="CDF"
              className="font-mono uppercase"
              onChange={(event) => setCode(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {t(currency ? 'platform.currencies.codeFixed' : 'platform.currencies.codeHint')}
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="currency-name">{t('platform.currencies.name')}</Label>
            <Input
              id="currency-name"
              value={name}
              maxLength={80}
              placeholder="Franc congolais"
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="currency-symbol">{t('platform.currencies.symbol')}</Label>
            <Input
              id="currency-symbol"
              value={symbol}
              maxLength={8}
              placeholder="FC"
              onChange={(event) => setSymbol(event.target.value)}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('dashboard.common.cancel')}
          </Button>
          <Button disabled={!valid || pending} onClick={submit}>
            {t('platform.currencies.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

import type { Control, FieldValues, Path } from 'react-hook-form';
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@shared/ui';
import { useTranslation } from '@shared/lib';

/** What the form holds for these fields: empty strings mean "not said". */
export type CivilFieldValues = {
  nationality?: string;
  regime?: string;
  stateAssigned?: string;
};

const UNSET = 'unset';

/** The nationality, the regime and the State placement: what a Congolese bulletin prints. */
export const StudentCivilFields = <T extends FieldValues>({ control }: { control: Control<T> }) => {
  const { t } = useTranslation();
  const name = (field: keyof CivilFieldValues) => field as Path<T>;

  const choice = (
    field: keyof CivilFieldValues,
    label: string,
    options: Array<[string, string]>,
  ) => (
    <FormField
      control={control}
      name={name(field)}
      render={({ field: f }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <Select
            onValueChange={(value) => f.onChange(value === UNSET ? '' : value)}
            value={(f.value as string | undefined) || UNSET}
          >
            <FormControl>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
            </FormControl>
            <SelectContent>
              <SelectItem value={UNSET}>{t('dashboard.students.fields.unknown')}</SelectItem>
              {options.map(([value, text]) => (
                <SelectItem key={value} value={value}>
                  {text}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FormMessage />
        </FormItem>
      )}
    />
  );

  return (
    <>
      <FormField
        control={control}
        name={name('nationality')}
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t('dashboard.students.fields.nationality')}</FormLabel>
            <FormControl>
              <Input {...field} value={(field.value as string | undefined) ?? ''} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      {choice('regime', t('dashboard.students.fields.regime'), [
        ['day', t('dashboard.students.regime.day')],
        ['boarding', t('dashboard.students.regime.boarding')],
        ['half_boarding', t('dashboard.students.regime.half_boarding')],
      ])}
      {choice('stateAssigned', t('dashboard.students.fields.stateAssigned'), [
        ['yes', t('dashboard.students.fields.yes')],
        ['no', t('dashboard.students.fields.no')],
      ])}
    </>
  );
};

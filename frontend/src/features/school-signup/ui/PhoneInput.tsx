import type { ComponentProps } from 'react';
import type { CountryCode } from 'libphonenumber-js';
import { Input } from '@/shared/ui';
import { callingCode, maskPhone, phoneExample } from '../phone';

type PhoneInputProps = Omit<ComponentProps<typeof Input>, 'value' | 'onChange'> & {
  value: string;
  onChange: (value: string) => void;
  country?: CountryCode;
};

/** A phone number typed under its country's mask, its calling code shown in front. */
export function PhoneInput({ value, onChange, country, ...props }: PhoneInputProps) {
  const prefix = value.startsWith('+') ? undefined : callingCode(country);
  return (
    <div className="flex items-center gap-2">
      {prefix && <span className="shrink-0 text-sm text-muted-foreground">{prefix}</span>}
      <Input
        {...props}
        type="tel"
        inputMode="tel"
        maxLength={24}
        placeholder={phoneExample(country)}
        value={value}
        // Not masked again while deleting, or a removed space would come straight back.
        onChange={(event) => {
          const next = event.target.value;
          onChange(next.length < value.length ? next : maskPhone(next, country));
        }}
      />
    </div>
  );
}

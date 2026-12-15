import { useState, type ComponentProps, type FormEvent, type ReactNode } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import {
  Alert,
  AlertDescription,
  Button,
  Checkbox,
  Input,
  Label,
  LocaleLink,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@/shared/ui';
import type { CountryCode } from 'libphonenumber-js';
import {
  type GradingChoice,
  type SchoolLevel,
  type SchoolSignupInput,
  useSubmitSchoolSignup,
} from '@entities/school-signup';
import {
  COUNTRIES,
  OTHER_COUNTRY,
  SUGGESTED_GRADING,
  countryName,
  sortedCountries,
} from '../countries';
import { toE164 } from '../phone';
import { usePlaces } from '../usePlaces';
import { fold } from '../places';
import { PhoneInput } from './PhoneInput';
import { PlaceInput } from './PlaceInput';

const LEVELS: SchoolLevel[] = ['preschool', 'primary', 'secondary'];
const GRADINGS: GradingChoice[] = ['french', 'percent', 'other'];
const ROLES = ['director', 'promoter', 'other'] as const;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const empty = {
  establishmentType: 'school' as 'school' | 'higher',
  schoolName: '',
  countryCode: '',
  city: '',
  commune: '',
  district: '',
  address: '',
  phone: '',
  email: '',
  studentCount: '',
  levels: [] as SchoolLevel[],
  gradingChoice: '' as GradingChoice | '',
  gradingOther: '',
  requesterFirstName: '',
  requesterLastName: '',
  requesterRole: 'director' as (typeof ROLES)[number],
  requesterPhone: '',
  requesterEmail: '',
  consent: false,
  website: '',
};

type Values = typeof empty;
type Errors = Partial<Record<keyof Values, string>>;

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * The public request to open a school, in three screens: the school's name, the
 * school, then who asks. It only sends a request: the platform decides.
 */
export function SchoolSignupForm() {
  const { t, locale } = useTranslation();
  const submit = useSubmitSchoolSignup();
  const [step, setStep] = useState(1);
  const [values, setValues] = useState<Values>(empty);
  const [errors, setErrors] = useState<Errors>({});
  /** Once the school chose a scale itself, changing the country keeps it. */
  const [scaleChosen, setScaleChosen] = useState(false);
  const isSchool = values.establishmentType === 'school';
  const country = COUNTRIES[values.countryCode] as CountryCode | undefined;
  const places = usePlaces(values.countryCode);
  const city = places.find((p) => fold(p.name) === fold(values.city));

  const set = <K extends keyof Values>(key: K, value: Values[K]) => {
    setValues((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => ({ ...previous, [key]: undefined }));
  };

  const chooseCountry = (code: string) => {
    set('countryCode', code);
    if (!scaleChosen) set('gradingChoice', SUGGESTED_GRADING[code] ?? '');
  };

  const input = (key: keyof Values & string, props: ComponentProps<typeof Input> = {}) => (
    <Field id={key} label={t(`schoolSignup.fields.${key}`)} error={errors[key]}>
      <Input
        id={key}
        value={values[key] as string}
        onChange={(event) => set(key, event.target.value)}
        aria-invalid={!!errors[key]}
        aria-describedby={errors[key] ? `${key}-error` : undefined}
        {...props}
      />
    </Field>
  );

  /** A name among those suggested, or one the school adds. */
  const place = (key: 'city' | 'commune' | 'district', names: string[] = []) => (
    <Field id={key} label={t(`schoolSignup.fields.${key}`)} error={errors[key]}>
      <PlaceInput
        id={key}
        names={names}
        value={values[key]}
        onChange={(value) => {
          set(key, value);
          // Another city has other communes and quarters.
          if (key === 'city' && fold(value) !== fold(values.city)) {
            set('commune', '');
            set('district', '');
          }
        }}
        labels={{
          choose: t('schoolSignup.choose'),
          search: t('schoolSignup.placeSearch'),
          add: (name) => t('schoolSignup.placeAdd', { name }),
        }}
        aria-invalid={!!errors[key]}
        aria-describedby={errors[key] ? `${key}-error` : undefined}
      />
    </Field>
  );

  const phoneField = (key: 'phone' | 'requesterPhone') => (
    <Field id={key} label={t(`schoolSignup.fields.${key}`)} error={errors[key]}>
      <PhoneInput
        id={key}
        country={country}
        value={values[key]}
        onChange={(value) => set(key, value)}
        autoComplete={key === 'requesterPhone' ? 'tel-national' : 'off'}
        aria-invalid={!!errors[key]}
        aria-describedby={errors[key] ? `${key}-error` : undefined}
      />
    </Field>
  );

  /** What is wrong on a screen, field by field. */
  const check = (screen: number): Errors => {
    const found: Errors = {};
    const required = (key: keyof Values) => {
      if (!String(values[key]).trim()) found[key] = t('schoolSignup.errors.required');
    };
    const phone = (key: 'phone' | 'requesterPhone') => {
      required(key);
      if (!found[key] && !toE164(values[key], country)) {
        found[key] = t('schoolSignup.errors.phone');
      }
    };
    if (screen === 1) required('schoolName');
    if (screen === 2) {
      required('countryCode');
      required('city');
      required('district');
      phone('phone');
      if (values.email.trim() && !EMAIL.test(values.email.trim())) {
        found.email = t('schoolSignup.errors.email');
      }
      if (values.studentCount && !(Number(values.studentCount) >= 1)) {
        found.studentCount = t('schoolSignup.errors.number');
      }
      if (isSchool) {
        if (values.levels.length === 0) found.levels = t('schoolSignup.errors.levels');
        if (!values.gradingChoice) found.gradingChoice = t('schoolSignup.errors.required');
        if (values.gradingChoice === 'other') required('gradingOther');
      }
    }
    if (screen === 3) {
      required('requesterFirstName');
      required('requesterLastName');
      phone('requesterPhone');
      required('requesterEmail');
      if (!found.requesterEmail && !EMAIL.test(values.requesterEmail.trim())) {
        found.requesterEmail = t('schoolSignup.errors.email');
      }
      if (!values.consent) found.consent = t('schoolSignup.errors.consent');
    }
    return found;
  };

  const next = (event: FormEvent) => {
    event.preventDefault();
    const found = check(step);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    if (step < 3) {
      setStep(step + 1);
      return;
    }
    const body: SchoolSignupInput = {
      establishmentType: values.establishmentType,
      schoolName: values.schoolName.trim(),
      countryCode: values.countryCode,
      city: values.city.trim(),
      commune: values.commune.trim() || undefined,
      district: values.district.trim(),
      address: values.address.trim() || undefined,
      phone: toE164(values.phone, country)!,
      email: values.email.trim() || undefined,
      studentCount: values.studentCount ? Number(values.studentCount) : undefined,
      levels: isSchool ? values.levels : [],
      gradingChoice: isSchool && values.gradingChoice ? values.gradingChoice : undefined,
      gradingOther:
        isSchool && values.gradingChoice === 'other' ? values.gradingOther.trim() : undefined,
      requesterFirstName: values.requesterFirstName.trim(),
      requesterLastName: values.requesterLastName.trim(),
      requesterRole: values.requesterRole,
      requesterPhone: toE164(values.requesterPhone, country)!,
      requesterEmail: values.requesterEmail.trim(),
      consent: true,
      locale: locale as SchoolSignupInput['locale'],
      website: values.website,
    };
    submit.mutate(body);
  };

  if (submit.data) {
    return (
      <div className="space-y-4 text-center">
        <CheckCircle2 className="mx-auto size-12 text-green-600" aria-hidden />
        <h2 className="text-2xl font-semibold">{t('schoolSignup.done.title')}</h2>
        <p className="text-slate-600">{t('schoolSignup.done.body')}</p>
        <p className="font-mono text-xl font-bold tracking-widest">{submit.data.reference}</p>
        <p className="text-sm text-muted-foreground">{t('schoolSignup.done.keep')}</p>
        {/* Once the platform has accepted the request, the requester gets a code by phone:
            this is where it is used, to choose the password. */}
        <LocaleLink
          to="/reset-password"
          className="inline-block rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          {t('schoolSignup.done.code')}
        </LocaleLink>
        <p className="text-xs text-muted-foreground">{t('schoolSignup.done.codeHint')}</p>
        <div>
          <LocaleLink to="/" className="inline-block text-sm text-blue-600 hover:underline">
            {t('schoolSignup.done.home')}
          </LocaleLink>
        </div>
      </div>
    );
  }

  const failure = submit.error?.message;
  const failureKey =
    failure === 'CONFLICT' ? 'duplicate' : failure === 'RATE_LIMITED' ? 'busy' : 'generic';

  return (
    <form onSubmit={next} noValidate className="space-y-5">
      <div>
        <p className="text-sm text-muted-foreground">
          {t('schoolSignup.step', { current: step, total: 3 })}
        </p>
        <h2 className="text-2xl font-semibold">
          {step === 1
            ? t('schoolSignup.titles.name')
            : step === 2
              ? values.schoolName
              : t('schoolSignup.titles.you')}
        </h2>
      </div>

      {step === 1 && (
        <>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{t('schoolSignup.fields.type')}</legend>
            {(['school', 'higher'] as const).map((type) => (
              <label key={type} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="establishmentType"
                  checked={values.establishmentType === type}
                  onChange={() => set('establishmentType', type)}
                />
                {t(`schoolSignup.types.${type}`)}
              </label>
            ))}
          </fieldset>
          {!isSchool && (
            <Alert>
              <AlertDescription>{t('schoolSignup.higherNotice')}</AlertDescription>
            </Alert>
          )}
          {input('schoolName', { maxLength: 255, autoFocus: true })}
        </>
      )}

      {step === 2 && (
        <>
          <Field
            id="countryCode"
            label={t('schoolSignup.fields.countryCode')}
            error={errors.countryCode}
          >
            <Select value={values.countryCode} onValueChange={chooseCountry}>
              <SelectTrigger id="countryCode" className="w-full">
                <SelectValue placeholder={t('schoolSignup.choose')} />
              </SelectTrigger>
              <SelectContent position="popper" className="max-h-72">
                {sortedCountries(locale).map((code) => (
                  <SelectItem key={code} value={code}>
                    {countryName(code, locale)}
                  </SelectItem>
                ))}
                <SelectItem value={OTHER_COUNTRY}>{t('schoolSignup.otherCountry')}</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          {place(
            'city',
            places.map((p) => p.name),
          )}
          {place('commune', city?.communes)}
          {place('district', city?.quarters)}
          {places.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {t('schoolSignup.placesHelp')} {t('schoolSignup.placesCredit')}
            </p>
          )}
          {input('address', { maxLength: 500 })}
          <div className="grid gap-4 sm:grid-cols-2">
            {phoneField('phone')}
            {input('email', { type: 'email', maxLength: 255 })}
          </div>
          {input('studentCount', { type: 'number', min: 1 })}

          {isSchool && (
            <>
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">{t('schoolSignup.fields.levels')}</legend>
                {LEVELS.map((level) => (
                  <label key={level} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={values.levels.includes(level)}
                      onCheckedChange={(checked) =>
                        set(
                          'levels',
                          checked === true
                            ? [...values.levels, level]
                            : values.levels.filter((l) => l !== level),
                        )
                      }
                    />
                    {t(`schoolSignup.levels.${level}`)}
                  </label>
                ))}
                {errors.levels && <p className="text-sm text-destructive">{errors.levels}</p>}
              </fieldset>

              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">{t('schoolSignup.fields.grading')}</legend>
                {GRADINGS.map((grading) => (
                  <label key={grading} className="flex items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name="gradingChoice"
                      checked={values.gradingChoice === grading}
                      onChange={() => {
                        setScaleChosen(true);
                        set('gradingChoice', grading);
                      }}
                    />
                    {t(`schoolSignup.gradings.${grading}`)}
                  </label>
                ))}
                {errors.gradingChoice && (
                  <p className="text-sm text-destructive">{errors.gradingChoice}</p>
                )}
              </fieldset>
              {values.gradingChoice === 'other' && input('gradingOther', { maxLength: 255 })}
            </>
          )}
        </>
      )}

      {step === 3 && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            {input('requesterFirstName', { maxLength: 100, autoComplete: 'given-name' })}
            {input('requesterLastName', { maxLength: 100, autoComplete: 'family-name' })}
          </div>
          <Field id="requesterRole" label={t('schoolSignup.fields.requesterRole')}>
            <Select
              value={values.requesterRole}
              onValueChange={(role) => set('requesterRole', role as Values['requesterRole'])}
            >
              <SelectTrigger id="requesterRole" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {ROLES.map((role) => (
                  <SelectItem key={role} value={role}>
                    {t(`schoolSignup.roles.${role}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {phoneField('requesterPhone')}
          {input('requesterEmail', { type: 'email', maxLength: 255, autoComplete: 'email' })}

          {/* Off screen and out of the tab order: only a program fills it. */}
          <div aria-hidden className="absolute -left-[9999px]">
            <Textarea
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={values.website}
              onChange={(event) => set('website', event.target.value)}
            />
          </div>

          <div className="space-y-1">
            <label className="flex items-start gap-2 text-sm">
              <Checkbox
                checked={values.consent}
                onCheckedChange={(checked) => set('consent', checked === true)}
              />
              {t('schoolSignup.consent')}
            </label>
            {errors.consent && <p className="text-sm text-destructive">{errors.consent}</p>}
          </div>
        </>
      )}

      {failure && (
        <Alert variant="destructive">
          <AlertDescription>{t(`schoolSignup.errors.${failureKey}`)}</AlertDescription>
        </Alert>
      )}

      <div className="flex justify-between gap-3">
        {step > 1 ? (
          <Button type="button" variant="outline" onClick={() => setStep(step - 1)}>
            {t('schoolSignup.back')}
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" disabled={submit.isPending}>
          {submit.isPending && <Loader2 className="mr-1.5 size-4 animate-spin" />}
          {t(step === 3 ? 'schoolSignup.send' : 'schoolSignup.next')}
        </Button>
      </div>
    </form>
  );
}

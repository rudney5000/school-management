import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
  Textarea,
} from '@/shared/ui';
import {
  useAcceptSignup,
  useRejectSignup,
  useRenewAccessCode,
  useSignupDetail,
  type AcceptSignupInput,
  type AccessCode,
  type SignupDetail,
} from '@entities/school-signup';
import { countryName, OTHER_COUNTRY } from '@features/school-signup/countries';

type Mode = 'view' | 'reject';

/** One request: what was asked, what to check, and the decision. */
export function SignupReviewDialog({
  id,
  onClose,
  onCode,
}: {
  id: string;
  onClose: () => void;
  /** Gets the access code to hand over: it is shown by the caller, once. */
  onCode: (code: AccessCode) => void;
}) {
  const { t } = useTranslation();
  const { data: request, isLoading, isError } = useSignupDetail(id);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        {isLoading && <Spinner />}
        {isError && <p className="text-sm text-destructive">{t('platform.loadFailed')}</p>}
        {request && <Review request={request} onClose={onClose} onCode={onCode} />}
      </DialogContent>
    </Dialog>
  );
}

function Review({
  request,
  onClose,
  onCode,
}: {
  request: SignupDetail;
  onClose: () => void;
  onCode: (code: AccessCode) => void;
}) {
  const { t, locale } = useTranslation();
  const [mode, setMode] = useState<Mode>('view');
  const [reason, setReason] = useState('');
  const [fix, setFix] = useState({
    city: request.city,
    commune: request.commune ?? '',
    district: request.district,
    countryName: '',
    countryCode: '',
  });
  const [grading, setGrading] = useState<'percent' | 'french' | ''>('');
  const accept = useAcceptSignup();
  const reject = useRejectSignup();
  const renew = useRenewAccessCode();

  const pending = request.status === 'pending';
  const higher = request.establishmentType === 'higher';
  const otherCountry = request.countryCode === OTHER_COUNTRY;
  const otherGrading = request.gradingChoice === 'other';
  const { checks } = request;
  const warned =
    checks.emailInUse || checks.phoneInUse || checks.similarSchools.length > 0 || higher;

  const missing =
    (otherCountry && (!fix.countryName.trim() || fix.countryCode.trim().length !== 3)) ||
    (otherGrading && !grading) ||
    !fix.city.trim() ||
    !fix.district.trim();

  // Only what the platform changed is sent: the rest is taken from the request.
  const body = (): AcceptSignupInput => {
    const changed: AcceptSignupInput = {};
    if (fix.city.trim() !== request.city) changed.city = fix.city.trim();
    if (fix.district.trim() !== request.district) changed.district = fix.district.trim();
    if (fix.commune.trim() && fix.commune.trim() !== (request.commune ?? '')) {
      changed.commune = fix.commune.trim();
    }
    if (otherCountry) {
      changed.countryName = fix.countryName.trim();
      changed.countryCode = fix.countryCode.trim();
    }
    if (otherGrading && grading) changed.grading = grading;
    return changed;
  };

  const onAccept = () =>
    accept.mutate(
      { id: request.id, input: body() },
      {
        onSuccess: ({ identifier, code, expiresAt }) => {
          toast.success(t('platform.accepted'));
          onClose();
          onCode({ identifier, code, expiresAt });
        },
      },
    );

  const onReject = () =>
    reject.mutate(
      { id: request.id, reason: reason.trim() },
      {
        onSuccess: () => {
          toast.success(t('platform.rejected'));
          onClose();
        },
      },
    );

  const onRenew = () =>
    renew.mutate(request.id, { onSuccess: (code) => (onClose(), onCode(code)) });

  const rows: [string, string | null][] = [
    [t('schoolSignup.fields.schoolName'), request.schoolName],
    [t('schoolSignup.fields.type'), t(`schoolSignup.types.${request.establishmentType}`)],
    [
      t('schoolSignup.fields.countryCode'),
      otherCountry ? t('schoolSignup.otherCountry') : countryName(request.countryCode, locale),
    ],
    [t('schoolSignup.fields.city'), request.city],
    [t('schoolSignup.fields.commune'), request.commune],
    [t('schoolSignup.fields.district'), request.district],
    [t('schoolSignup.fields.address'), request.address],
    [t('schoolSignup.fields.phone'), request.phone],
    [t('schoolSignup.fields.email'), request.email],
    [t('schoolSignup.fields.studentCount'), request.studentCount?.toString() ?? null],
    [
      t('schoolSignup.fields.levels'),
      request.levels.map((level) => t(`schoolSignup.levels.${level}`)).join(', '),
    ],
    [
      t('schoolSignup.fields.grading'),
      request.gradingChoice
        ? request.gradingChoice === 'other'
          ? `${t('schoolSignup.gradings.other')}: ${request.gradingOther ?? ''}`
          : t(`schoolSignup.gradings.${request.gradingChoice}`)
        : null,
    ],
    [
      t('platform.requester'),
      `${request.requesterFirstName} ${request.requesterLastName} (${t(`schoolSignup.roles.${request.requesterRole}`)})`,
    ],
    [t('schoolSignup.fields.requesterPhone'), request.requesterPhone],
    [t('schoolSignup.fields.requesterEmail'), request.requesterEmail],
  ];

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex flex-wrap items-center gap-2">
          {request.schoolName}
          <Badge variant={request.status === 'rejected' ? 'outline' : 'secondary'}>
            {t(`platform.status.${request.status}`)}
          </Badge>
        </DialogTitle>
        <DialogDescription>
          {request.reference} ·{' '}
          {new Date(request.createdAt).toLocaleString(locale, { dateStyle: 'medium' })}
        </DialogDescription>
      </DialogHeader>

      {warned && (
        <div className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="flex items-center gap-1.5 font-medium">
            <AlertTriangle className="size-4" aria-hidden />
            {t('platform.checks.title')}
          </p>
          <ul className="list-disc pl-5">
            {higher && <li>{t('platform.checks.higher')}</li>}
            {checks.emailInUse && <li>{t('platform.checks.emailInUse')}</li>}
            {checks.phoneInUse && <li>{t('platform.checks.phoneInUse')}</li>}
            {checks.similarSchools.map((school) => (
              <li key={school.id}>{t('platform.checks.similarSchool', { name: school.name })}</li>
            ))}
          </ul>
        </div>
      )}
      {checks.similarRequests.length > 0 && (
        <p className="text-sm text-muted-foreground">
          {t('platform.checks.similarRequests', {
            list: checks.similarRequests
              .map((r) => `${r.reference} (${t(`platform.status.${r.status}`)})`)
              .join(', '),
          })}
        </p>
      )}

      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-medium break-words">{value}</dd>
            </div>
          ))}
      </dl>

      {request.status === 'rejected' && (
        <p className="text-sm">
          <span className="text-muted-foreground">{t('platform.reason')}: </span>
          {request.rejectionReason}
        </p>
      )}

      {pending && !higher && mode === 'view' && (
        <fieldset className="space-y-3 rounded-lg border p-3">
          <legend className="px-1 text-sm font-medium">{t('platform.correct.title')}</legend>
          <p className="text-xs text-muted-foreground">{t('platform.correct.hint')}</p>
          <div className="grid gap-3 sm:grid-cols-3">
            {(['city', 'commune', 'district'] as const).map((key) => (
              <div key={key} className="space-y-1">
                <Label htmlFor={`fix-${key}`}>{t(`schoolSignup.fields.${key}`)}</Label>
                <Input
                  id={`fix-${key}`}
                  value={fix[key]}
                  maxLength={100}
                  onChange={(event) => setFix({ ...fix, [key]: event.target.value })}
                />
              </div>
            ))}
          </div>
          {otherCountry && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="fix-countryName">{t('platform.correct.countryName')}</Label>
                <Input
                  id="fix-countryName"
                  value={fix.countryName}
                  maxLength={100}
                  onChange={(event) => setFix({ ...fix, countryName: event.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="fix-countryCode">{t('platform.correct.countryCode')}</Label>
                <Input
                  id="fix-countryCode"
                  value={fix.countryCode}
                  maxLength={3}
                  className="uppercase"
                  onChange={(event) => setFix({ ...fix, countryCode: event.target.value })}
                />
              </div>
            </div>
          )}
          {otherGrading && (
            <div className="space-y-1">
              <Label htmlFor="fix-grading">{t('platform.correct.grading')}</Label>
              <Select value={grading} onValueChange={(value) => setGrading(value as never)}>
                <SelectTrigger id="fix-grading" className="w-full">
                  <SelectValue placeholder={t('schoolSignup.choose')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="french">{t('schoolSignup.gradings.french')}</SelectItem>
                  <SelectItem value="percent">{t('schoolSignup.gradings.percent')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </fieldset>
      )}

      {pending && mode === 'reject' && (
        <div className="space-y-1">
          <Label htmlFor="reject-reason">{t('platform.rejectReason')}</Label>
          <Textarea
            id="reject-reason"
            value={reason}
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
          />
          <p className="text-xs text-muted-foreground">{t('platform.rejectHint')}</p>
        </div>
      )}

      <DialogFooter>
        {request.status === 'accepted' && request.subSchoolId && (
          <Button variant="outline" onClick={onRenew} disabled={renew.isPending}>
            {t('platform.newCode')}
          </Button>
        )}
        {pending && mode === 'view' && (
          <>
            <Button variant="outline" onClick={() => setMode('reject')}>
              {t('platform.reject')}
            </Button>
            <Button onClick={onAccept} disabled={higher || missing || accept.isPending}>
              {t('platform.accept')}
            </Button>
          </>
        )}
        {pending && mode === 'reject' && (
          <>
            <Button variant="outline" onClick={() => setMode('view')}>
              {t('schoolSignup.back')}
            </Button>
            <Button
              variant="destructive"
              onClick={onReject}
              disabled={reason.trim().length < 3 || reject.isPending}
            >
              {t('platform.reject')}
            </Button>
          </>
        )}
      </DialogFooter>
    </>
  );
}

import { useState } from 'react';
import { Check, Copy, KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import { useAppSelector } from '@shared/store/hooks';
import { selectRole } from '@features/auth/model/selectors';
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
} from '@/shared/ui';
import {
  STAFF_ROLES,
  useChangeStaffRole,
  useCreateStaffAccount,
  useNewStaffCode,
  useSetStaffActive,
  useStaffAccounts,
  type HandoverCode,
  type StaffMember,
  type StaffRole,
} from '@entities/staff-account';

type IdentifierType = 'email' | 'phone' | 'username';

/** The code to hand over: shown once, with what to say to the person. */
function HandoverDialog({
  name,
  handover,
  onClose,
}: {
  name: string;
  handover: HandoverCode;
  onClose: () => void;
}) {
  const { t, locale } = useTranslation();
  const [copied, setCopied] = useState(false);
  const until = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(
    new Date(handover.expiresAt),
  );
  const copy = async () => {
    await navigator.clipboard.writeText(handover.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('staffAccounts.handover.title', { name })}</DialogTitle>
          <DialogDescription>{t('staffAccounts.handover.help')}</DialogDescription>
        </DialogHeader>
        <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/40 px-4 py-3">
          <span className="font-mono text-2xl font-bold tracking-widest">{handover.code}</span>
          <Button type="button" variant="outline" size="sm" onClick={copy}>
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
            {copied ? t('staffAccounts.handover.copied') : t('staffAccounts.handover.copy')}
          </Button>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>{t('staffAccounts.handover.once')}</li>
          <li>{t('staffAccounts.handover.until', { date: until })}</li>
          <li>{t('staffAccounts.handover.where')}</li>
        </ul>
        <p className="text-xs text-muted-foreground">{t('staffAccounts.handover.notShownAgain')}</p>
        <DialogFooter>
          <Button onClick={onClose}>{t('staffAccounts.handover.done')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CreateDialog({
  member,
  canGiveSecretary,
  onClose,
  onCreated,
}: {
  member: StaffMember;
  canGiveSecretary: boolean;
  onClose: () => void;
  onCreated: (handover: HandoverCode) => void;
}) {
  const { t } = useTranslation();
  const create = useCreateStaffAccount();
  const roles = STAFF_ROLES.filter((role) => role !== 'secretary' || canGiveSecretary);
  const [role, setRole] = useState<StaffRole>(
    roles.includes('treasurer') ? 'treasurer' : roles[0]!,
  );
  const [type, setType] = useState<IdentifierType>('email');
  const [value, setValue] = useState(member.email);

  const pick = (next: IdentifierType) => {
    setType(next);
    setValue(next === 'email' ? member.email : next === 'phone' ? (member.phone ?? '') : '');
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            create.mutate(
              {
                workerId: member.workerId,
                role,
                identifier: { type, value: value.trim() },
              },
              { onSuccess: ({ code, expiresAt }) => onCreated({ code, expiresAt }) },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {t('staffAccounts.create.title', { name: `${member.firstName} ${member.lastName}` })}
            </DialogTitle>
            <DialogDescription>{t('staffAccounts.create.help')}</DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5">
            <Label>{t('staffAccounts.create.role')}</Label>
            <Select value={role} onValueChange={(next) => setRole(next as StaffRole)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {roles.map((option) => (
                  <SelectItem key={option} value={option}>
                    {t(`staffAccounts.roles.${option}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t(`staffAccounts.roleHelp.${role}`)}</p>
          </div>

          <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
            <div className="space-y-1.5">
              <Label>{t('staffAccounts.create.signInWith')}</Label>
              <Select value={type} onValueChange={(next) => pick(next as IdentifierType)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(['email', 'phone', 'username'] as const).map((option) => (
                    <SelectItem key={option} value={option}>
                      {t(`staffAccounts.identifiers.${option}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="staff-identifier">{t(`staffAccounts.identifiers.${type}`)}</Label>
              <Input
                id="staff-identifier"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                autoComplete="off"
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('staffAccounts.cancel')}
            </Button>
            <Button type="submit" disabled={create.isPending || value.trim().length < 3}>
              {create.isPending && <Spinner />}
              {t('staffAccounts.create.submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ConfirmDialog({
  title,
  help,
  confirm,
  pending,
  onClose,
  onConfirm,
}: {
  title: string;
  help: string;
  confirm: string;
  pending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{help}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('staffAccounts.cancel')}
          </Button>
          <Button variant="destructive" onClick={onConfirm} disabled={pending}>
            {pending && <Spinner />}
            {confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The accounts of the staff of the campus, for the direction: who has one, with which role, and
 * who does not. An account is handed over with a one-time code, never a password.
 */
export default function StaffAccountsPage() {
  const { t, locale } = useTranslation();
  const actorRole = useAppSelector(selectRole);
  // The secretary holds rights an admin does not: only the director opens or changes that account.
  const canGiveSecretary = actorRole === 'director' || actorRole === 'super_admin';
  const { data: staff = [], isLoading, isError } = useStaffAccounts();
  const newCode = useNewStaffCode();
  const changeRole = useChangeStaffRole();
  const setActive = useSetStaffActive();

  const [creating, setCreating] = useState<StaffMember | null>(null);
  const [handover, setHandover] = useState<{ name: string; code: HandoverCode } | null>(null);
  const [turningOff, setTurningOff] = useState<StaffMember | null>(null);

  const nameOf = (member: StaffMember) => `${member.firstName} ${member.lastName}`;
  const when = (iso: string | null) =>
    iso
      ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(iso))
      : t('staffAccounts.neverSignedIn');

  const giveNewCode = (member: StaffMember) =>
    newCode.mutate(member.account!.userId, {
      onSuccess: (code) => setHandover({ name: nameOf(member), code }),
    });

  return (
    <div className="min-h-screen bg-secondary/40">
      <header className="sticky top-0 z-20 border-b bg-background">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
          <KeyRound className="size-5 text-muted-foreground" aria-hidden />
          <h1 className="flex-1 text-lg font-bold tracking-tight sm:text-xl">
            {t('staffAccounts.title')}
          </h1>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-4 px-4 py-6 sm:px-6 sm:py-8">
        <p className="text-sm text-muted-foreground">{t('staffAccounts.subtitle')}</p>

        {isLoading ? (
          <div className="py-16 text-center">
            <Spinner />
          </div>
        ) : isError ? (
          <p className="py-10 text-center text-sm text-destructive">
            {t('staffAccounts.loadFailed')}
          </p>
        ) : staff.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {t('staffAccounts.empty')}
          </p>
        ) : (
          <ul className="divide-y rounded-xl border bg-card">
            {staff.map((member) => {
              const account = member.account;
              return (
                <li
                  key={member.workerId}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="font-medium">{nameOf(member)}</p>
                    <p className="text-sm text-muted-foreground">
                      {member.jobTitle ?? t('staffAccounts.noJobTitle')}
                    </p>
                    {account && (
                      <p className="text-xs text-muted-foreground">
                        {account.email ?? account.phone ?? account.username} ·{' '}
                        {t('staffAccounts.lastSignIn', { date: when(account.lastLoginAt) })}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!account ? (
                      <>
                        <Badge variant="outline">{t('staffAccounts.noAccount')}</Badge>
                        <Button size="sm" onClick={() => setCreating(member)}>
                          {t('staffAccounts.open')}
                        </Button>
                      </>
                    ) : !account.managed ? (
                      <>
                        <Badge variant="secondary">
                          {t(`staffAccounts.roles.${account.role}`, { defaultValue: account.role })}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {t('staffAccounts.schoolOwn')}
                        </span>
                      </>
                    ) : (
                      <>
                        {!account.isActive && (
                          <Badge variant="destructive">{t('staffAccounts.off')}</Badge>
                        )}
                        <Select
                          value={account.role}
                          disabled={changeRole.isPending}
                          onValueChange={(role) =>
                            changeRole.mutate(
                              { userId: account.userId, role: role as StaffRole },
                              { onSuccess: () => toast.success(t('staffAccounts.roleChanged')) },
                            )
                          }
                        >
                          <SelectTrigger
                            className="h-8 w-40"
                            aria-label={t('staffAccounts.create.role')}
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {STAFF_ROLES.filter(
                              (role) =>
                                canGiveSecretary ||
                                (role !== 'secretary' && account.role !== 'secretary'),
                            ).map((role) => (
                              <SelectItem key={role} value={role}>
                                {t(`staffAccounts.roles.${role}`)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={newCode.isPending}
                          onClick={() => giveNewCode(member)}
                        >
                          {t('staffAccounts.newCode')}
                        </Button>
                        {account.isActive ? (
                          <Button size="sm" variant="ghost" onClick={() => setTurningOff(member)}>
                            {t('staffAccounts.turnOff')}
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={setActive.isPending}
                            onClick={() =>
                              setActive.mutate(
                                { userId: account.userId, active: true },
                                { onSuccess: () => toast.success(t('staffAccounts.turnedOn')) },
                              )
                            }
                          >
                            {t('staffAccounts.turnOn')}
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </main>

      {creating && (
        <CreateDialog
          member={creating}
          canGiveSecretary={canGiveSecretary}
          onClose={() => setCreating(null)}
          onCreated={(code) => {
            setHandover({ name: nameOf(creating), code });
            setCreating(null);
          }}
        />
      )}
      {handover && (
        <HandoverDialog
          name={handover.name}
          handover={handover.code}
          onClose={() => setHandover(null)}
        />
      )}
      {turningOff && (
        <ConfirmDialog
          title={t('staffAccounts.turnOffTitle', { name: nameOf(turningOff) })}
          help={t('staffAccounts.turnOffHelp')}
          confirm={t('staffAccounts.turnOff')}
          pending={setActive.isPending}
          onClose={() => setTurningOff(null)}
          onConfirm={() =>
            setActive.mutate(
              { userId: turningOff.account!.userId, active: false },
              {
                onSuccess: () => {
                  toast.success(t('staffAccounts.turnedOff'));
                  setTurningOff(null);
                },
              },
            )
          }
        />
      )}
    </div>
  );
}

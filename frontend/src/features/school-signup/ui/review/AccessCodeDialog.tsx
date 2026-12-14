import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui';
import type { AccessCode } from '@entities/school-signup';

/**
 * The code that opens the director's account. It is shown here and nowhere else:
 * the server keeps only a hash, so closing this window loses it (a new one can
 * be asked for until the director has chosen a password).
 */
export function AccessCodeDialog({ access, onClose }: { access: AccessCode; onClose: () => void }) {
  const { t, locale } = useTranslation();
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    await navigator.clipboard.writeText(access.code);
    setCopied(true);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('platform.code.title')}</DialogTitle>
          <DialogDescription>{t('platform.code.explain')}</DialogDescription>
        </DialogHeader>

        <dl className="space-y-3 text-sm">
          <div>
            <dt className="text-muted-foreground">{t('platform.code.identifier')}</dt>
            <dd className="font-medium break-all">{access.identifier}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t('platform.code.code')}</dt>
            <dd className="flex items-center gap-2">
              <code className="rounded-md bg-muted px-3 py-1.5 text-base font-semibold tracking-wider select-all">
                {access.code}
              </code>
              <Button variant="outline" size="sm" onClick={copy}>
                {copied ? (
                  <Check className="mr-1.5 size-4" aria-hidden />
                ) : (
                  <Copy className="mr-1.5 size-4" aria-hidden />
                )}
                {t(copied ? 'platform.code.copied' : 'platform.code.copy')}
              </Button>
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t('platform.code.expires')}</dt>
            <dd>
              {new Date(access.expiresAt).toLocaleString(locale, {
                dateStyle: 'long',
                timeStyle: 'short',
              })}
            </dd>
          </div>
        </dl>

        <p className="text-sm font-medium text-destructive">{t('platform.code.once')}</p>

        <DialogFooter>
          <Button onClick={onClose}>{t('platform.code.done')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

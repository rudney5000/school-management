import { useState } from 'react';
import { useTranslation } from '@shared/lib';
import {
  Button,
  Checkbox,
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
} from '@/shared/ui';
import { DEFAULT_BORDER, DEFAULT_FOOTER, type BorderColor, type PageDecor } from '../model/layout';
import { AssetPicker } from './AssetPicker';

const COLORS: BorderColor[] = ['primary', 'accent', 'text', 'muted'];

/** The image behind the page, the frame around it and the line at its foot. */
export function PageDecorDialog({
  decor,
  onClose,
  onSubmit,
}: {
  decor: PageDecor;
  onClose: () => void;
  onSubmit: (decor: PageDecor) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<PageDecor>(decor);
  const border = draft.border;
  const footer = draft.footer ?? DEFAULT_FOOTER;
  const setFooter = (patch: Partial<typeof footer>) =>
    setDraft((d) => ({ ...d, footer: { ...(d.footer ?? DEFAULT_FOOTER), ...patch } }));
  const setBorder = (patch: Partial<typeof DEFAULT_BORDER>) =>
    setDraft((d) => ({ ...d, border: { ...(d.border ?? DEFAULT_BORDER), ...patch } }));
  const number = (value: string) => (value === '' ? undefined : Number(value));

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <form
          className="space-y-6"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit(draft);
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('templateEditor.pageDecor.title')}</DialogTitle>
            <DialogDescription>{t('templateEditor.pageDecor.help')}</DialogDescription>
          </DialogHeader>

          <section className="space-y-2">
            <AssetPicker
              kind="background"
              label={t('templateEditor.pageDecor.background')}
              value={draft.background}
              onChange={(background) => setDraft((d) => ({ ...d, background }))}
            />
            <p className="text-xs text-muted-foreground">
              {t('templateEditor.pageDecor.backgroundHelp')}
            </p>
          </section>

          <section className="space-y-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <Checkbox
                checked={!!border}
                onCheckedChange={(on) =>
                  setDraft((d) => ({ ...d, border: on === true ? DEFAULT_BORDER : undefined }))
                }
              />
              {t('templateEditor.pageDecor.border')}
            </label>
            {border && (
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="space-y-1.5">
                  <Label>{t('templateEditor.pageDecor.borderColor')}</Label>
                  <Select
                    value={border.color}
                    onValueChange={(color) => setBorder({ color: color as BorderColor })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {COLORS.map((color) => (
                        <SelectItem key={color} value={color}>
                          {t(`templateEditor.pageDecor.colors.${color}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>{t('templateEditor.pageDecor.borderStyle')}</Label>
                  <Select
                    value={border.style}
                    onValueChange={(style) => setBorder({ style: style as 'single' | 'double' })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="single">{t('templateEditor.pageDecor.single')}</SelectItem>
                      <SelectItem value="double">{t('templateEditor.pageDecor.double')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>{t('templateEditor.pageDecor.borderWidth')}</Label>
                  <Input
                    type="number"
                    min={0.2}
                    max={3}
                    step={0.1}
                    value={border.width}
                    onChange={(e) => setBorder({ width: number(e.target.value) ?? 0.8 })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>{t('templateEditor.pageDecor.borderInset')}</Label>
                  <Input
                    type="number"
                    min={0}
                    max={40}
                    step={1}
                    value={border.inset}
                    onChange={(e) => setBorder({ inset: number(e.target.value) ?? 6 })}
                  />
                </div>
              </div>
            )}
          </section>

          <section className="space-y-3">
            <div>
              <p className="text-sm font-medium">{t('templateEditor.pageDecor.footer')}</p>
              <p className="text-xs text-muted-foreground">
                {t('templateEditor.pageDecor.footerHelp')}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {(['left', 'center', 'right'] as const).map((side) => (
                <div key={side} className="space-y-1.5">
                  <Label htmlFor={`footer-${side}`}>{t(`templateEditor.pageDecor.${side}`)}</Label>
                  <Input
                    id={`footer-${side}`}
                    maxLength={200}
                    value={footer[side] ?? ''}
                    onChange={(e) => setFooter({ [side]: e.target.value || undefined })}
                  />
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={footer.line}
                  onCheckedChange={(line) => setFooter({ line: line === true })}
                />
                {t('templateEditor.pageDecor.footerLine')}
              </label>
              <div className="flex items-center gap-2 text-sm">
                <Label htmlFor="footer-size">{t('templateEditor.pageDecor.footerSize')}</Label>
                <Input
                  id="footer-size"
                  type="number"
                  className="w-20"
                  min={5}
                  max={12}
                  step={0.5}
                  value={footer.size}
                  onChange={(e) => setFooter({ size: number(e.target.value) ?? 7.5 })}
                />
              </div>
            </div>
          </section>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('documentsPage.revokeDialog.cancel')}
            </Button>
            <Button type="submit">{t('templateEditor.blockDialog.apply')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

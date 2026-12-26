import { useRef, useState } from 'react';
import { ImageIcon, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import { Button, Label } from '@/shared/ui';
import {
  useDocumentAssets,
  useDocumentAssetUrl,
  useRemoveDocumentAsset,
  useUploadDocumentAsset,
  type DocumentAssetKind,
} from '@entities/issued-document';

const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_BYTES = 10 * 1024 * 1024;

/** A checkerboard behind the picture, so a transparent stamp can be told from a white one. */
const CHECKERBOARD =
  'bg-[length:12px_12px] bg-[linear-gradient(45deg,#e5e7eb_25%,transparent_25%,transparent_75%,#e5e7eb_75%),linear-gradient(45deg,#e5e7eb_25%,#fff_25%,#fff_75%,#e5e7eb_75%)] bg-[position:0_0,6px_6px]';

function Picture({ asset, className }: { asset: string; className?: string }) {
  const { t } = useTranslation();
  const url = useDocumentAssetUrl(asset);
  return (
    <div
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded border ${CHECKERBOARD} ${className ?? 'size-14'}`}
    >
      {url ? (
        <img src={url} alt={t('templateEditor.assets.alt')} className="size-full object-contain" />
      ) : (
        <ImageIcon className="size-5 text-neutral-400" />
      )}
    </div>
  );
}

/**
 * Chooses an image of the school for a document (a stamp, a signature, a logo), or sends a new
 * one. The value is the reference the layout stores, `asset:<id>`; nothing else of the image
 * is kept in the template.
 */
export function AssetPicker({
  kind,
  value,
  onChange,
  label,
}: {
  kind: DocumentAssetKind;
  value: string | undefined;
  onChange: (ref: string | undefined) => void;
  label: string;
}) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const library = useDocumentAssets(kind);
  const upload = useUploadDocumentAsset();
  const remove = useRemoveDocumentAsset();

  const send = (file: File | undefined) => {
    if (input.current) input.current.value = '';
    if (!file) return;
    if (!ACCEPTED.includes(file.type))
      return void toast.error(t('templateEditor.assets.wrongType'));
    if (file.size > MAX_BYTES) return void toast.error(t('templateEditor.assets.tooLarge'));
    upload.mutate(
      { kind, picture: file },
      {
        onSuccess: (asset) => {
          onChange(`asset:${asset.id}`);
          setOpen(false);
        },
        onError: (failure) =>
          toast.error(failure.message || t('templateEditor.assets.uploadFailed')),
      },
    );
  };

  const erase = (id: string) =>
    remove.mutate(id, {
      onSuccess: () => {
        toast.success(t('templateEditor.assets.deleted'));
        if (value === `asset:${id}`) onChange(undefined);
      },
      onError: (failure) => toast.error(failure.message || t('templateEditor.assets.deleteFailed')),
    });

  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div className="flex flex-wrap items-center gap-2">
        {value ? (
          <Picture asset={value} />
        ) : (
          <div className="flex size-14 items-center justify-center rounded border border-dashed text-[10px] text-muted-foreground">
            {t('templateEditor.assets.none')}
          </div>
        )}
        <Button type="button" size="sm" variant="outline" onClick={() => setOpen((v) => !v)}>
          {t('templateEditor.assets.choose')}
        </Button>
        <input
          ref={input}
          type="file"
          accept={ACCEPTED.join(',')}
          className="sr-only"
          onChange={(event) => send(event.target.files?.[0])}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={upload.isPending}
          onClick={() => input.current?.click()}
        >
          <Upload className="mr-1 size-4" />
          {upload.isPending
            ? t('templateEditor.assets.uploading')
            : t('templateEditor.assets.upload')}
        </Button>
        {value && (
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange(undefined)}>
            {t('templateEditor.assets.clear')}
          </Button>
        )}
      </div>
      {open && (
        <div className="rounded-lg border bg-muted/30 p-3">
          <p className="mb-2 text-xs font-medium text-muted-foreground">
            {t('templateEditor.assets.library')}
          </p>
          {(library.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('templateEditor.assets.empty')}</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {(library.data ?? []).map((asset) => {
                const ref = `asset:${asset.id}`;
                return (
                  <li key={asset.id} className="group relative">
                    <button
                      type="button"
                      onClick={() => {
                        onChange(ref);
                        setOpen(false);
                      }}
                      className={`rounded ${value === ref ? 'ring-2 ring-primary' : 'hover:ring-2 hover:ring-primary/40'}`}
                    >
                      <Picture asset={ref} className="size-16" />
                    </button>
                    <button
                      type="button"
                      title={t('templateEditor.assets.delete')}
                      aria-label={t('templateEditor.assets.delete')}
                      disabled={remove.isPending}
                      onClick={() => erase(asset.id)}
                      className="absolute -right-1.5 -top-1.5 hidden rounded-full bg-background p-1 text-destructive shadow ring-1 ring-border group-hover:block focus-visible:block"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

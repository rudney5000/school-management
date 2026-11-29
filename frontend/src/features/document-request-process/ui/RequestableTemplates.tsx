import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import { useRequestableTemplates, useSetRequestable } from '@entities/document-request';

/** The school chooses what students and parents may ask for. */
export function RequestableTemplates({ subSchoolId }: { subSchoolId: string | undefined }) {
  const { t } = useTranslation();
  const { data: templates = [] } = useRequestableTemplates(subSchoolId);
  const save = useSetRequestable(subSchoolId);
  const open = templates.filter((tpl) => tpl.requestable).length;

  return (
    <details className="rounded-xl bg-card ring-1 ring-foreground/10">
      <summary className="cursor-pointer px-5 py-4 font-semibold">
        {t('documentRequests.requestable.title', { total: open })}
      </summary>
      <div className="space-y-3 border-t px-5 py-4">
        <p className="text-sm text-muted-foreground">{t('documentRequests.requestable.hint')}</p>
        {templates.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('documentRequests.requestable.none')}</p>
        ) : (
          <ul className="space-y-2">
            {templates.map((tpl) => (
              <li key={tpl.id}>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={tpl.requestable}
                    disabled={save.isPending}
                    onChange={(e) =>
                      save.mutate(
                        { templateId: tpl.id, requestable: e.target.checked },
                        {
                          onError: (error) =>
                            toast.error(error.message || t('documentRequests.failed')),
                        },
                      )
                    }
                  />
                  {tpl.name}
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import { Input, Spinner } from '@/shared/ui';
import { useStudentSearch } from '@entities/fee';

/** Looks a student of the campus up by name, to open their account without going through a class. */
export function StudentSearch({ onSelect }: { onSelect: (studentId: string) => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const { data: hits = [], isFetching } = useStudentSearch(query);

  // A search is sent once the typing pauses, not on every key.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text), 250);
    return () => clearTimeout(timer);
  }, [text]);

  const asking = text.trim().length >= 2;

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t('fees.search.placeholder')}
        aria-label={t('fees.search.label')}
        className="bg-background pl-9"
      />
      {asking && (
        <div className="absolute z-30 mt-1 w-full overflow-hidden rounded-lg border bg-popover shadow-lg">
          {isFetching && hits.length === 0 ? (
            <div className="p-4 text-center">
              <Spinner />
            </div>
          ) : hits.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">{t('fees.search.noResult')}</p>
          ) : (
            <ul className="max-h-72 overflow-y-auto py-1">
              {hits.map((hit) => (
                <li key={hit.id}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
                    onClick={() => {
                      setText('');
                      setQuery('');
                      onSelect(hit.id);
                    }}
                  >
                    <span className="font-medium">
                      {hit.firstName} {hit.lastName}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      {hit.classes.join(', ')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

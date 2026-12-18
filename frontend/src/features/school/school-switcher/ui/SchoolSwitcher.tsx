import * as React from 'react';
import { Check, ChevronsUpDown, PlusCircle } from 'lucide-react';
import { useAppSelector, useAppDispatch } from '@/shared/store/hooks';
import { cn } from '@/shared/lib/utils';
import { useTranslation } from '@/shared/lib/useTranslation';

import { useSubSchools } from '@entities/sub-school/lib/useSubSchools.ts';
import type { SubSchool } from '@entities/sub-school/model/types';
import { subSchoolLogoUrl } from '@entities/sub-school/lib/subSchoolLogo';
import { setSelectedSubSchoolId } from '@entities/sub-school/model/slice';
import { useCurrentSubSchoolId } from '@entities/sub-school/lib/useCurrentSubSchoolId';
import { useRouter } from '@tanstack/react-router';
import {
  Button,
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  Dialog,
  DialogTrigger,
  DialogContent,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/shared/ui';
import { SchoolAvatar } from '@features/school/ui/SchoolAvatar';

export function SchoolSwitcher() {
  const { t } = useTranslation();
  const [isOpen, setOpen] = React.useState(false);
  const [showCreateDialog, setShowCreateDialog] = React.useState(false);

  const dispatch = useAppDispatch();
  const currentSubSchoolId = useCurrentSubSchoolId();
  const selectedSubSchoolId = useAppSelector((state) => state.subSchool.selectedSubSchoolId);
  const router = useRouter();

  const auth = useAppSelector((state) => state.auth);
  const userSchoolId = auth.schoolId;

  const { data: subSchools, isLoading } = useSubSchools(userSchoolId || '');

  const selectedSubSchool = React.useMemo<SubSchool | null>(() => {
    if (!currentSubSchoolId || !subSchools) return null;
    return subSchools.find((sub) => sub.id === currentSubSchoolId) ?? null;
  }, [currentSubSchoolId, subSchools]);

  // The same section of the other school. What belongs to this one (a student,
  // a template...) does not exist there, so the address stops before it.
  const open = (id: string) => {
    dispatch(setSelectedSubSchoolId(id));
    setOpen(false);
    const { pathname } = router.state.location;
    if (!currentSubSchoolId || !pathname.includes(currentSubSchoolId)) return;
    const [start, rest = ''] = pathname.split(currentSubSchoolId);
    const kept: string[] = [];
    for (const part of rest.split('/').filter(Boolean)) {
      if (/^[0-9a-f]{8}-/i.test(part) || part === 'new') break;
      kept.push(part);
    }
    router.history.push(`${start}${id}/${kept.join('/') || 'dashboard'}`);
  };

  React.useEffect(() => {
    if (subSchools?.length && !selectedSubSchoolId) {
      dispatch(setSelectedSubSchoolId(subSchools[0].id));
    }
  }, [subSchools, selectedSubSchool, dispatch]);

  const groupedSubSchools = React.useMemo(() => {
    if (!subSchools) return new Map<string, SubSchool[]>();

    const groups = new Map<string, SubSchool[]>();
    subSchools.forEach((sub) => {
      const existing = groups.get(sub.schoolId) || [];
      existing.push(sub);
      groups.set(sub.schoolId, existing);
    });
    return groups;
  }, [subSchools]);

  if (!userSchoolId || isLoading) {
    return <div className="w-[260px] min-w-0 h-9 animate-pulse bg-zinc-100 rounded" />;
  }

  return (
    <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
      <Popover open={isOpen} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={isOpen}
            aria-label={t('school.selectSchool')}
            className="w-[260px] min-w-0 shrink justify-between rounded-xl border-zinc-200/80 hover:bg-zinc-50/80 shadow-sm"
          >
            {selectedSubSchool ? (
              <>
                <SchoolAvatar
                  name={selectedSubSchool.name}
                  logoUrl={subSchoolLogoUrl(selectedSubSchool)}
                  className="mr-2"
                />
                <span className="truncate">{selectedSubSchool.name}</span>
              </>
            ) : (
              <span className="text-zinc-400 truncate">{t('school.selectSchool')}</span>
            )}
            <ChevronsUpDown className="ml-auto h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>

        <PopoverContent className="w-[260px] p-0 bg-card text-zinc-900 ">
          <Command>
            <CommandList>
              <CommandInput placeholder={t('school.searchSchool')} />
              <CommandEmpty>{t('school.noSchoolFound')}</CommandEmpty>

              {Array.from(groupedSubSchools.entries()).map(([schoolId, subs]) => (
                <CommandGroup key={schoolId}>
                  {subs.map((subSchool) => {
                    const isSelected = currentSubSchoolId === subSchool.id;

                    return (
                      <CommandItem
                        key={subSchool.id}
                        disabled={!!auth.subSchoolId && auth.subSchoolId !== subSchool.id}
                        onSelect={() => open(subSchool.id)}
                        className="text-sm"
                      >
                        <SchoolAvatar
                          name={subSchool.name}
                          logoUrl={subSchoolLogoUrl(subSchool)}
                          className="mr-2"
                        />
                        <span className="truncate">{subSchool.name}</span>
                        <Check
                          className={cn(
                            'ml-auto h-4 w-4 shrink-0',
                            isSelected ? 'opacity-100' : 'opacity-0',
                          )}
                        />
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              ))}
            </CommandList>

            <CommandSeparator />

            <CommandList>
              <CommandGroup>
                <DialogTrigger asChild>
                  <CommandItem onSelect={() => setOpen(false)} className="cursor-pointer">
                    <PlusCircle className="mr-2 h-5 w-5" />
                    {t('school.createSchool')}
                  </CommandItem>
                </DialogTrigger>
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      <DialogContent className="sm:max-w-[425px] bg-card text-zinc-900">
        <CreateSchoolForm onSuccess={() => setShowCreateDialog(false)} />
      </DialogContent>
    </Dialog>
  );
}

function CreateSchoolForm({ onSuccess }: { onSuccess: () => void }) {
  const { t } = useTranslation();

  return (
    <div className="p-6">
      <h2 className="text-lg font-semibold mb-4 text-zinc-900">{t('school.createSchool')}</h2>
      <Button onClick={onSuccess} className="w-full">
        {t('common.create')}
      </Button>
    </div>
  );
}

import type { ColumnDef } from '@tanstack/react-table';
import { ArrowUpDown, Scale } from 'lucide-react';
import { Badge, Button, DropdownMenuItem } from '@shared/ui';
import { ActionsComponent } from '@shared/ui/common/ActionsComponent';
import { cn } from '@shared/lib';
import type { TFunction } from 'i18next';
import type { Class } from '@entities/class';

interface ClassColumnsOptions {
  t: TFunction;
  /** Left out for those who do not write the classes: the actions are then not offered. */
  onEdit?: (classItem: Class) => void;
  onDelete?: (classItem: Class) => void;
  onSubjects: (classItem: Class) => void;
}

export function getClassColumns({
  t,
  onEdit,
  onDelete,
  onSubjects,
}: ClassColumnsOptions): ColumnDef<Class>[] {
  return [
    {
      accessorKey: 'name',
      meta: { primary: true },
      header: ({ column }) => (
        <Button
          variant="ghost"
          className="-ml-3 h-8"
          onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
        >
          {t('dashboard.classes.columns.name')} <ArrowUpDown className="ml-2 h-3.5 w-3.5" />
        </Button>
      ),
      cell: ({ row }) => (
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary text-xs font-semibold flex-shrink-0">
            {(row.getValue('name') as string)?.[0]}
          </div>
          <div className="min-w-0">
            <p className="whitespace-normal font-medium text-foreground">{row.getValue('name')}</p>
            <p className="truncate text-xs text-muted-foreground @lg:hidden">
              {row.original.gradeLevel} · {row.original.studentsCount ?? 0}/{row.original.capacity}
            </p>
          </div>
        </div>
      ),
    },
    {
      accessorKey: 'gradeLevel',
      meta: { from: 'S' },
      header: ({ column }) => (
        <Button
          variant="ghost"
          className="-ml-3 h-8"
          onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
        >
          Niveau <ArrowUpDown className="ml-2 h-3.5 w-3.5" />
        </Button>
      ),
      cell: ({ row }) => (
        <Badge variant="secondary" className="font-normal bg-muted text-muted-foreground">
          {[row.original.gradeLevel, row.original.series].filter(Boolean).join(' · ')}
        </Badge>
      ),
    },
    {
      accessorKey: 'teacher',
      meta: { from: 'M' },
      header: 'Enseignant',
      // A class can have several teachers, or none yet.
      cell: ({ row }) => {
        const teachers = row.original.teacher ?? [];
        if (teachers.length === 0) {
          return <span className="text-sm text-muted-foreground">—</span>;
        }
        return (
          <div className="flex flex-col gap-1">
            {teachers.map((name) => (
              <div key={name} className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-muted text-muted-foreground text-[11px] font-medium flex-shrink-0">
                  {name
                    .split(' ')
                    .map((n) => n[0])
                    .join('')
                    .slice(0, 2)}
                </div>
                <span className="text-sm text-foreground">{name}</span>
              </div>
            ))}
          </div>
        );
      },
    },
    {
      accessorKey: 'studentsCount',
      meta: { from: 'S' },
      header: 'Effectif',
      cell: ({ row }) => {
        const count = row.getValue('studentsCount') as number;
        const capacity = row.original.capacity;
        const ratio = Math.round((count / capacity) * 100);
        return (
          <div className="flex flex-col gap-1.5 w-32">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-foreground">
                {count}/{capacity}
              </span>
              <span className="text-muted-foreground">{ratio}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
              <div
                className={cn(
                  'h-full rounded-full',
                  ratio >= 100 ? 'bg-rose-500' : ratio >= 80 ? 'bg-amber-500' : 'bg-primary',
                )}
                style={{ width: `${Math.min(ratio, 100)}%` }}
              />
            </div>
          </div>
        );
      },
    },
    {
      accessorKey: 'isActive',
      meta: { from: 'M' },
      header: 'Statut',
      cell: ({ row }) => (
        <Badge
          variant="secondary"
          className={cn(
            'gap-1.5 font-medium',
            row.getValue('isActive')
              ? 'bg-emerald-50 text-emerald-600 hover:bg-emerald-50'
              : 'bg-zinc-100 text-zinc-500 hover:bg-zinc-100',
          )}
        >
          <span
            className={cn(
              'h-1.5 w-1.5 rounded-full',
              row.getValue('isActive') ? 'bg-emerald-500' : 'bg-zinc-400',
            )}
          />
          {row.getValue('isActive') ? 'Actif' : 'Inactif'}
        </Badge>
      ),
    },
    {
      id: 'actions',
      enableHiding: false,
      cell: ({ row }) => (
        <ActionsComponent<Class>
          row={row}
          onEditAction={onEdit && (() => onEdit(row.original))}
          onDeleteAction={onDelete && (() => onDelete(row.original))}
        >
          <DropdownMenuItem className="space-x-4" onClick={() => onSubjects(row.original)}>
            <Scale className="h-4 w-4" />
            <p>{t('dashboard.classes.subjects.menu')}</p>
          </DropdownMenuItem>
        </ActionsComponent>
      ),
    },
  ];
}

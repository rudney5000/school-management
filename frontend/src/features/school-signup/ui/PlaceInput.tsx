import { useState, type ComponentProps } from 'react';
import { ChevronsUpDown, Plus } from 'lucide-react';
import {
  Button,
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/shared/ui';
import { fold } from '../places';

/** A country can have thousands of names: only the first matches are drawn. */
const SHOWN = 50;

type PlaceInputProps = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  names: string[];
  labels: { choose: string; search: string; add: (name: string) => string };
} & Pick<ComponentProps<typeof Input>, 'aria-invalid' | 'aria-describedby'>;

/**
 * A place chosen among the suggested names, or added when it is not among them.
 * Without any suggestion, it is a plain text field.
 */
export function PlaceInput({ id, value, onChange, names, labels, ...aria }: PlaceInputProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  if (names.length === 0) {
    return (
      <Input
        id={id}
        maxLength={100}
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        {...aria}
      />
    );
  }

  const typed = search.trim().slice(0, 100);
  const sought = fold(typed);
  const matches = names.filter((name) => fold(name).includes(sought)).slice(0, SHOWN);
  const isNew = !!sought && !names.some((name) => fold(name) === sought);

  const choose = (name: string) => {
    onChange(name);
    setSearch('');
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="w-full justify-between font-normal"
          {...aria}
        >
          <span className={value ? 'truncate' : 'truncate text-muted-foreground'}>
            {value || labels.choose}
          </span>
          <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
        {/* Filtered here, accents aside, so the list must not filter it again. */}
        <Command shouldFilter={false}>
          <CommandInput value={search} onValueChange={setSearch} placeholder={labels.search} />
          <CommandList>
            <CommandGroup>
              {matches.map((name) => (
                <CommandItem key={name} value={name} onSelect={() => choose(name)}>
                  {name}
                </CommandItem>
              ))}
              {isNew && (
                <CommandItem value={`add:${typed}`} onSelect={() => choose(typed)}>
                  <Plus className="size-4" />
                  {labels.add(typed)}
                </CommandItem>
              )}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

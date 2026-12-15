import React from 'react';
import { useClasses } from '@entities/class';
import {
  FormControl,
  FormItem,
  FormLabel,
  FormMessage,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@shared/ui';
import { useTranslation } from '@shared/lib';

// Radix Select cannot hold an empty value, so "no class" travels as this marker.
const NO_CLASS = '__none__';

type StudentClassSelectProps = {
  subSchoolId?: string;
  /** Id of the chosen class, empty for none. */
  value?: string;
  onChange: (classId: string) => void;
  hint: string;
};

/** Optional class picker shared by the add and edit student forms. */
export const StudentClassSelect: React.FC<StudentClassSelectProps> = ({
  subSchoolId,
  value,
  onChange,
  hint,
}) => {
  const { t } = useTranslation();
  const { data: classes } = useClasses(subSchoolId);

  return (
    <FormItem>
      <FormLabel>{t('dashboard.students.fields.class')}</FormLabel>
      <Select
        value={value || NO_CLASS}
        onValueChange={(next) => onChange(next === NO_CLASS ? '' : next)}
      >
        <FormControl>
          <SelectTrigger>
            <SelectValue placeholder={t('dashboard.students.fields.classPlaceholder')} />
          </SelectTrigger>
        </FormControl>
        <SelectContent>
          <SelectItem value={NO_CLASS}>{t('dashboard.students.fields.noClass')}</SelectItem>
          {classes?.map((c) => (
            <SelectItem key={c.id} value={c.id}>
              {c.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">{hint}</p>
      <FormMessage />
    </FormItem>
  );
};

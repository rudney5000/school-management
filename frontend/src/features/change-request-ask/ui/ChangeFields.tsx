import { useTranslation } from '@shared/lib';
import {
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui';
import { useChangeWording, type ChangeTargetName } from '@entities/change-request';

const STATUSES = ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'] as const;

const FIGURES: Record<string, { min: number; max: number }> = {
  score: { min: 0, max: 999.99 },
  maxScore: { min: 0.01, max: 999.99 },
  coefficient: { min: 0.01, max: 99.99 },
};

const TEXT_LIMITS: Record<string, number> = { comment: 500, reason: 1000, note: 255 };

/** The values of one record, as they should become. */
export function ChangeFields({
  tableName,
  values,
  onChange,
}: {
  tableName: ChangeTargetName;
  values: Record<string, string>;
  onChange: (field: string, value: string) => void;
}) {
  const { t } = useTranslation();
  const wording = useChangeWording();

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {Object.entries(values).map(([field, value]) => {
        const id = `change-${tableName}-${field}`;
        const figure = FIGURES[field];
        return (
          <div key={field} className={figure || field === 'status' ? '' : 'sm:col-span-2'}>
            <Label htmlFor={id} className="mb-1.5">
              {wording.field(field)}
            </Label>
            {field === 'status' ? (
              <Select value={value} onValueChange={(next) => onChange(field, next)}>
                <SelectTrigger id={id} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUSES.map((status) => (
                    <SelectItem key={status} value={status}>
                      {t(`changeRequests.attendance.${status}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                id={id}
                type={figure ? 'number' : 'text'}
                step={figure ? '0.01' : undefined}
                min={figure?.min}
                max={figure?.max}
                maxLength={TEXT_LIMITS[field]}
                value={value}
                onChange={(e) => onChange(field, e.target.value)}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

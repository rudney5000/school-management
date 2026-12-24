import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useParams } from '@tanstack/react-router';
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@shared/ui';
import {
  CLASS_CYCLES,
  createClassSchema,
  type CreateClassDto,
  useCreateClass,
} from '@entities/class';
import CustomDrawer from '@shared/ui/custom-drawer/custom-drawer';
import { useTranslation } from '@shared/lib';

/** The value of the choice for a class that belongs to no cycle yet. */
const NO_CYCLE = 'none';

type Props = {
  isOpen?: boolean;
  handleOpen?: () => void;
  handleSuccess?: () => void;
  submitButtonLabel?: string;
};

export const AddClassForm: React.FC<Props> = ({
  isOpen,
  handleOpen,
  handleSuccess,
  submitButtonLabel,
}) => {
  const { t } = useTranslation();
  const { subSchoolId } = useParams({ strict: false });

  const form = useForm<CreateClassDto>({
    resolver: zodResolver(createClassSchema),
    mode: 'onTouched',
    defaultValues: {
      subSchoolId: subSchoolId ?? '',
    },
  });

  const { mutate, isPending } = useCreateClass();

  function onSubmit(dto: CreateClassDto) {
    mutate(dto, {
      onSuccess: () => {
        form.reset();
        handleSuccess?.();
      },
    });
  }

  return (
    <CustomDrawer
      isOpen={isOpen}
      handleOpen={handleOpen}
      drawerTitle={t('dashboard.classes.form.addTitle')}
      drawerDescription={t('dashboard.classes.form.addDescription')}
    >
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('dashboard.classes.fields.name')}</FormLabel>
                <FormControl>
                  <Input {...field} placeholder="Ex: 6ème A" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="gradeLevel"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('dashboard.classes.fields.gradeLevel')}</FormLabel>
                <FormControl>
                  <Input {...field} placeholder="Ex: Collège" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="cycle"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('dashboard.classes.fields.cycle')}</FormLabel>
                <Select
                  value={field.value ?? NO_CYCLE}
                  onValueChange={(value) => field.onChange(value === NO_CYCLE ? null : value)}
                >
                  <FormControl>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value={NO_CYCLE}>{t('dashboard.classes.cycles.none')}</SelectItem>
                    {CLASS_CYCLES.map((cycle) => (
                      <SelectItem key={cycle} value={cycle}>
                        {t(`dashboard.classes.cycles.${cycle}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="series"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('dashboard.classes.fields.series')}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    value={field.value ?? ''}
                    maxLength={20}
                    placeholder={t('dashboard.classes.fields.seriesPlaceholder')}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="capacity"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('dashboard.classes.fields.capacity')}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    type="number"
                    min="1"
                    onChange={(e) =>
                      field.onChange(e.target.value === '' ? '' : Number(e.target.value))
                    }
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <div className="flex justify-end pt-4 gap-2">
            <Button type="button" variant="outline" onClick={handleOpen}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? t('common.loading') : (submitButtonLabel ?? t('common.add'))}
            </Button>
          </div>
        </form>
      </Form>
    </CustomDrawer>
  );
};

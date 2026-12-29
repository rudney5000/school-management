import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useParams } from '@tanstack/react-router';
import {
  Button,
  Input,
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@shared/ui';

import {
  civilFieldsOf,
  createStudentSchema,
  type CreateStudentFormValues,
  useCreateStudent,
} from '@entities/student';
import { StudentCivilFields } from './StudentCivilFields';
import { StudentClassSelect } from './StudentClassSelect';
import CustomDrawer from '@shared/ui/custom-drawer/custom-drawer';
import { useTranslation } from '@shared/lib';

type AddStudentFormProps = {
  isOpen?: boolean;
  handleOpen?: () => void;
  handleSuccess?: () => void;
  submitButtonLabel?: string;
};

export const AddStudentForm: React.FC<AddStudentFormProps> = ({
  isOpen,
  handleOpen,
  handleSuccess,
  submitButtonLabel,
}) => {
  const { t } = useTranslation();
  const { subSchoolId } = useParams({ strict: false });

  const form = useForm<CreateStudentFormValues>({
    resolver: zodResolver(createStudentSchema),
    mode: 'onTouched',
    defaultValues: {
      subSchoolId: subSchoolId ?? '',
      isActive: true,
    },
  });

  const { mutate, isPending } = useCreateStudent();

  function onSubmit(dto: CreateStudentFormValues) {
    // An empty class is not a UUID: leave it out so the student is created without one.
    const { classId, email, matricule, nationality, regime, stateAssigned, ...rest } = dto;
    const civil = civilFieldsOf({ nationality, regime, stateAssigned });
    mutate(
      {
        ...rest,
        ...(classId ? { classId } : {}),
        ...(email ? { email } : {}),
        // Left out, the server gives the next number of the campus.
        ...(matricule ? { matricule } : {}),
        ...(civil.nationality ? { nationality: civil.nationality } : {}),
        ...(civil.regime ? { regime: civil.regime } : {}),
        ...(civil.stateAssigned !== null ? { stateAssigned: civil.stateAssigned } : {}),
      },
      {
        onSuccess: () => {
          form.reset();
          handleSuccess?.();
        },
      },
    );
  }

  return (
    <CustomDrawer
      isOpen={isOpen}
      handleOpen={handleOpen}
      drawerTitle={t('dashboard.students.form.addTitle')}
      drawerDescription={t('dashboard.students.form.addDescription')}
    >
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-1">
          <FormField
            control={form.control}
            name="firstName"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('dashboard.students.fields.firstName')}</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="lastName"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('dashboard.students.fields.lastName')}</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('dashboard.students.fields.email')}</FormLabel>
                <FormControl>
                  <Input {...field} type="email" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="phone"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('dashboard.students.fields.phone')}</FormLabel>
                <FormControl>
                  <Input {...field} placeholder="+243 ..." />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="gender"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('dashboard.students.fields.gender')}</FormLabel>
                <Select onValueChange={field.onChange} defaultValue={field.value}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder={t('common.select')} />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="male">{t('dashboard.students.gender.male')}</SelectItem>
                    <SelectItem value="female">{t('dashboard.students.gender.female')}</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="dateOfBirth"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('dashboard.students.fields.dateOfBirth')}</FormLabel>
                <FormControl>
                  <Input {...field} type="date" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="birthPlace"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('dashboard.students.fields.birthPlace')}</FormLabel>
                <FormControl>
                  <Input {...field} value={field.value ?? ''} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="matricule"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('dashboard.students.fields.matricule')}</FormLabel>
                <FormControl>
                  <Input {...field} value={field.value ?? ''} />
                </FormControl>
                <FormDescription>{t('dashboard.students.fields.matriculeHint')}</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <StudentCivilFields control={form.control} />

          <FormField
            control={form.control}
            name="enrollmentDate"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('dashboard.students.fields.enrollmentDate')}</FormLabel>
                <FormControl>
                  <Input {...field} type="date" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="classId"
            render={({ field }) => (
              <StudentClassSelect
                subSchoolId={subSchoolId}
                value={field.value}
                onChange={field.onChange}
                hint={t('dashboard.students.fields.classHint')}
              />
            )}
          />

          <FormField
            control={form.control}
            name="address"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('dashboard.students.fields.address')}</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="image"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('dashboard.students.fields.image')}</FormLabel>
                <FormControl>
                  <Input {...field} placeholder="https://..." />
                </FormControl>
                {field.value && (
                  <img
                    src={field.value}
                    alt="Aperçu"
                    className="w-12 h-12 rounded-full object-cover mt-1"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                )}
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="isActive"
            render={({ field }) => (
              <FormItem className="flex items-center justify-between rounded-lg border p-3">
                <FormLabel className="cursor-pointer">
                  {t('dashboard.students.fields.isActive')}
                </FormLabel>
                <FormControl>
                  <Switch checked={field.value} onCheckedChange={field.onChange} />
                </FormControl>
              </FormItem>
            )}
          />

          <div className="flex justify-end pt-2">
            <Button type="submit" disabled={isPending}>
              {isPending ? t('common.loading') : (submitButtonLabel ?? t('common.add'))}
            </Button>
          </div>
        </form>
      </Form>
    </CustomDrawer>
  );
};

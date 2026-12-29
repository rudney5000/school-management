import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Button,
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@shared/ui';
import {
  type UpdateStudentFormValues,
  updateStudentSchema,
  type Student,
  useUpdateStudent,
  civilFieldsOf,
} from '@entities/student';
import CustomDrawer from '@shared/ui/custom-drawer/custom-drawer';
import { StudentCivilFields } from './StudentCivilFields';
import { StudentClassSelect } from './StudentClassSelect';
import { useTranslation } from '@shared/lib';
import { useParams } from '@tanstack/react-router';

type Props = {
  student: Student;
  isOpen?: boolean;
  handleOpen?: () => void;
  handleSuccess?: () => void;
  submitButtonLabel?: string;
};

export const EditStudentForm: React.FC<Props> = ({
  student,
  isOpen,
  handleOpen,
  handleSuccess,
  submitButtonLabel = 'Modifier',
}) => {
  const form = useForm<UpdateStudentFormValues>({
    resolver: zodResolver(updateStudentSchema),
    mode: 'onTouched',
    defaultValues: {
      ...student,
      image: student.image ?? undefined,
      email: student.email ?? undefined,
      phone: student.phone ?? undefined,
      address: student.address ?? undefined,
      birthPlace: student.birthPlace ?? undefined,
      matricule: student.matricule ?? undefined,
      nationality: student.nationality ?? '',
      regime: student.regime ?? '',
      stateAssigned: student.stateAssigned == null ? '' : student.stateAssigned ? 'yes' : 'no',
      parentId: student.parentId ?? undefined,
      classId: student.classId ?? '',
    },
  });
  const { t } = useTranslation();

  const { mutate, isPending } = useUpdateStudent();

  const { subSchoolId } = useParams({ strict: false });

  function onSubmit(dto: UpdateStudentFormValues) {
    // The form holds an empty string for "no class"; the API expects null.
    // An empty address takes the address away.
    const payload = {
      ...dto,
      classId: dto.classId || null,
      email: dto.email || null,
      // Emptied, the matricule goes away; the school can ask the list for a new one.
      matricule: dto.matricule || null,
      ...civilFieldsOf(dto),
    };
    mutate(
      { id: student.id, dto: payload, subSchoolId: subSchoolId! },
      {
        onSuccess: () => {
          handleSuccess?.();
        },
      },
    );
  }

  return (
    <CustomDrawer
      isOpen={isOpen}
      handleOpen={handleOpen}
      drawerTitle={t('dashboard.students.form.editTitle')}
      drawerDescription={t('dashboard.students.form.editDescription')}
    >
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit, (errors) => console.log('errors', errors))}
          className="space-y-1"
        >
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
                <FormDescription>
                  {t('dashboard.students.fields.matriculeHintEdit')}
                </FormDescription>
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
                value={field.value ?? ''}
                onChange={field.onChange}
                hint={t('dashboard.students.fields.classHintEdit')}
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

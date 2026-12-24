import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { handleApiError } from '@shared/lib';
import type { CommonError } from '@shared/helperClass/CommonError';
import { classApi } from '@entities/class/api/class.api';
import type { ClassSubjects, CopySubjectsResult } from '@entities/class/model/subjects';

/** The answer of a call, or the error as a message a person can read. */
function unwrap<T>(response: { IsSuccess: boolean; result: unknown }): T {
  if (response.IsSuccess) return response.result as T;
  throw new Error((response.result as CommonError).Message);
}

const key = (classId?: string) => ['classes', 'subjects', classId] as const;

/** The subjects of the school, with what a class has and the coefficient it gave each. */
export const useClassSubjects = (classId?: string) =>
  useQuery<ClassSubjects, Error>({
    queryKey: key(classId),
    enabled: !!classId,
    queryFn: async () => unwrap(await classApi.subjects(classId!)),
  });

/** A change of subjects changes what a report card adds up: it is read again. */
function useSubjectMutation<TInput, TOutput>(
  classId: string,
  run: (input: TInput) => Promise<TOutput>,
) {
  const queryClient = useQueryClient();
  return useMutation<TOutput, Error, TInput>({
    mutationFn: run,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key(classId) }),
    onError: handleApiError,
  });
}

export const useSetClassSubject = (classId: string) =>
  useSubjectMutation(
    classId,
    async ({
      courseId,
      ...changes
    }: {
      courseId: string;
      coefficient?: number | null;
      teacherId?: string | null;
    }) => unwrap<ClassSubjects>(await classApi.setSubject(classId, courseId, changes)),
  );

export const useRemoveClassSubject = (classId: string) =>
  useSubjectMutation(classId, async (courseId: string) =>
    unwrap<void>(await classApi.removeSubject(classId, courseId)),
  );

export const useCopyClassSubjects = (classId: string) =>
  useSubjectMutation(classId, async (fromClassId: string) =>
    unwrap<CopySubjectsResult>(await classApi.copySubjects(classId, fromClassId)),
  );

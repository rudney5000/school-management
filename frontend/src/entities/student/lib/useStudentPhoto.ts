import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { studentApi } from '@entities/student/api/student.api';
import type { CommonError } from '@shared/helperClass/CommonError';

const FIVE_MINUTES = 5 * 60 * 1000;

/**
 * The photo of a student as a data URL, or undefined while it loads or when there is none.
 * Nothing is asked for a student without a photo.
 */
export const useStudentPhoto = (studentId: string, hasPhoto: boolean | undefined) =>
  useQuery<string, Error>({
    queryKey: ['student-photo', studentId],
    enabled: !!studentId && !!hasPhoto,
    staleTime: FIVE_MINUTES,
    retry: false,
    queryFn: async () => {
      const response = await studentApi.getPhoto(studentId);
      if (!response.IsSuccess) throw new Error((response.result as CommonError).Message);
      return response.result as string;
    },
  });

function usePhotoMutation<T>(run: (variables: T) => ReturnType<typeof studentApi.removePhoto>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (variables: T) => {
      const response = await run(variables);
      if (!response.IsSuccess) throw new Error((response.result as CommonError).Message);
    },
    onSuccess: () => {
      // The lists say who has a photo, and every avatar shows the new one.
      queryClient.invalidateQueries({ queryKey: ['student-photo'] });
      queryClient.invalidateQueries({ queryKey: ['student'] });
      queryClient.invalidateQueries({ queryKey: ['students'] });
    },
  });
}

/** Sends a student's picture: the server reduces it to a small portrait. */
export const useSetStudentPhoto = () =>
  usePhotoMutation(({ id, picture }: { id: string; picture: Blob }) =>
    studentApi.setPhoto(id, picture),
  );

export const useRemoveStudentPhoto = () =>
  usePhotoMutation((id: string) => studentApi.removePhoto(id));

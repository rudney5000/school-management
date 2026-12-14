import { useMutation } from '@tanstack/react-query';
import type { CommonError } from '@shared/helperClass/CommonError';
import { schoolSignupApi } from '@entities/school-signup/api/school-signup.api';
import type { SchoolSignupInput } from '@entities/school-signup/model/types';

/** Sends the request; a refusal is thrown as its error code, for the form to word. */
export function useSubmitSchoolSignup() {
  return useMutation<{ reference: string }, Error, SchoolSignupInput>({
    mutationFn: async (input) => {
      const response = await schoolSignupApi.submit(input);
      if (response.IsSuccess) return response.result as { reference: string };
      throw new Error((response.result as CommonError).Code);
    },
  });
}

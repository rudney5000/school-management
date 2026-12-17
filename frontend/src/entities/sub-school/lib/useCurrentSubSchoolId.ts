import { useParams } from '@tanstack/react-router';
import { useAppSelector } from '@shared/store/hooks';

/**
 * The school on screen: the one in the address, as for every request a page
 * makes. Outside a school's pages, the school of the account.
 */
export function useCurrentSubSchoolId() {
  const { subSchoolId } = useParams({ strict: false }) as { subSchoolId?: string };
  const own = useAppSelector((state) => state.auth.subSchoolId);
  return subSchoolId ?? own;
}

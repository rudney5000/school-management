import { useParams } from '@tanstack/react-router';
import { useMyChildrenExams } from '@entities/exams';
import { ReadOnlyExamsTable } from '@/pages/exams/ui/ReadOnlyExamsTable';

/** The exams of the parent's children. */
export function ChildrenExamsTable() {
  const { subSchoolId } = useParams({ strict: false });
  const { data, isLoading, isError } = useMyChildrenExams(subSchoolId);

  return <ReadOnlyExamsTable data={data} isLoading={isLoading} isError={isError} />;
}

import { Navigation } from '@shared/ui';
import { SchoolSignupForm } from '@features/school-signup/ui/SchoolSignupForm';

/** Public: where "Get started" leads. */
export default function RegisterSchoolPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <Navigation />
      <div className="mx-auto max-w-xl rounded-3xl bg-white p-6 shadow-sm sm:p-8">
        <SchoolSignupForm />
      </div>
    </div>
  );
}

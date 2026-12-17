import { StatusIcon } from './StatusIcon';
import type { AttendanceStatus } from '@entities/attendances';

const FULL_CYCLE: AttendanceStatus[] = ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'];

interface StatusToggleProps {
  status?: AttendanceStatus;
  onChange: (status: AttendanceStatus) => void;
  allowedStatuses?: AttendanceStatus[];
}

export function StatusToggle({ status, onChange, allowedStatuses }: StatusToggleProps) {
  const cycle = allowedStatuses ?? FULL_CYCLE;
  const current = status && cycle.includes(status) ? status : undefined;

  // From an empty cell the first click gives the first status of the cycle.
  const handleClick = () => {
    const idx = current ? cycle.indexOf(current) : -1;
    onChange(cycle[(idx + 1) % cycle.length]);
  };

  return (
    <button
      onClick={handleClick}
      className="rounded-full p-1 hover:bg-muted transition-colors cursor-pointer"
      title={`Statut: ${current ?? '—'} — cliquer pour changer`}
    >
      {current ? (
        <StatusIcon status={current} />
      ) : (
        <span className="block size-5 rounded-full border border-dashed border-muted-foreground/60" />
      )}
    </button>
  );
}

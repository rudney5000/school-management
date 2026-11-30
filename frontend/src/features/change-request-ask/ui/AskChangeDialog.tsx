import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
  Textarea,
} from '@/shared/ui';
import {
  useChangeTargets,
  useChangeWording,
  useCreateChangeRequest,
  type ChangeTargetName,
} from '@entities/change-request';
import { useStudents } from '@entities/student';
import { changedFields, toForm } from '../lib';
import { ChangeFields } from './ChangeFields';

const TYPES: ChangeTargetName[] = ['grades', 'student_attendances'];

/** Asks the school to correct one grade or one attendance of a student. */
export function AskChangeDialog({
  subSchoolId,
  open,
  onClose,
}: {
  subSchoolId: string;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const wording = useChangeWording();
  const [tableName, setTableName] = useState<ChangeTargetName>('grades');
  const [studentId, setStudentId] = useState('');
  const [rowId, setRowId] = useState('');
  const [edited, setEdited] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const { data: students = [] } = useStudents(open ? subSchoolId : undefined);
  const targets = useChangeTargets(subSchoolId, tableName, studentId);
  const create = useCreateChangeRequest(subSchoolId);

  const target = targets.data?.find((one) => one.rowId === rowId);
  const initial = target ? toForm(target.values) : {};
  const values = { ...initial, ...edited };
  const changes = target ? changedFields(initial, values) : null;
  const ready = !!changes && Object.keys(changes).length > 0 && !!reason.trim();

  const pickRow = (next: string) => {
    setRowId(next);
    setEdited({});
  };

  const close = () => {
    setStudentId('');
    pickRow('');
    setReason('');
    onClose();
  };

  const submit = () => {
    if (!ready) return;
    create.mutate(
      { tableName, rowId, changes, reason: reason.trim() },
      {
        onSuccess: () => {
          toast.success(t('changeRequests.sent'));
          close();
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('changeRequests.new')}</DialogTitle>
          <DialogDescription>{t('changeRequests.ask.help')}</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <Label htmlFor="change-type" className="mb-1.5">
              {t('changeRequests.ask.type')}
            </Label>
            <Select
              value={tableName}
              onValueChange={(next) => {
                setTableName(next as ChangeTargetName);
                pickRow('');
              }}
            >
              <SelectTrigger id="change-type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {t(`changeRequests.type.${type}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label htmlFor="change-student" className="mb-1.5">
              {t('changeRequests.ask.student')}
            </Label>
            <Select
              value={studentId}
              onValueChange={(next) => {
                setStudentId(next);
                pickRow('');
              }}
            >
              <SelectTrigger id="change-student" className="w-full">
                <SelectValue placeholder={t('changeRequests.ask.choose')} />
              </SelectTrigger>
              <SelectContent>
                {[...students]
                  .sort((a, b) =>
                    `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`),
                  )
                  .map((student) => (
                    <SelectItem key={student.id} value={student.id}>
                      {student.lastName} {student.firstName}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>

          {studentId && targets.isLoading && <Spinner />}
          {studentId && targets.data?.length === 0 && (
            <p className="text-sm text-muted-foreground">{t('changeRequests.ask.nothing')}</p>
          )}
          {!!targets.data?.length && (
            <div>
              <Label htmlFor="change-record" className="mb-1.5">
                {t('changeRequests.ask.record')}
              </Label>
              <Select value={rowId} onValueChange={pickRow}>
                <SelectTrigger id="change-record" className="w-full">
                  <SelectValue placeholder={t('changeRequests.ask.choose')} />
                </SelectTrigger>
                <SelectContent>
                  {targets.data.map((one) => (
                    <SelectItem key={one.rowId} value={one.rowId}>
                      {wording.subject(tableName, one.subject)}
                      {' — '}
                      {tableName === 'grades'
                        ? `${wording.value('score', one.values.score)} / ${wording.value('maxScore', one.values.maxScore)}`
                        : wording.value('status', one.values.status)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {target && (
            <>
              <ChangeFields
                tableName={tableName}
                values={values}
                onChange={(field, value) => setEdited((all) => ({ ...all, [field]: value }))}
              />
              <div>
                <Label htmlFor="change-reason" className="mb-1.5">
                  {t('changeRequests.reason')}
                </Label>
                <Textarea
                  id="change-reason"
                  maxLength={1000}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={close}>
            {t('changeRequests.cancel')}
          </Button>
          <Button onClick={submit} disabled={!ready || create.isPending}>
            {create.isPending && <Spinner />}
            {t('changeRequests.ask.send')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

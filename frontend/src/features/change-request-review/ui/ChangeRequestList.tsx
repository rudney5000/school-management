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
  Spinner,
  Tabs,
  TabsList,
  TabsTrigger,
  Textarea,
} from '@/shared/ui';
import {
  useChangeRequests,
  useDecideChangeRequest,
  type ChangeRequest,
  type ChangeRequestStatus,
} from '@entities/change-request';
import { ChangeRequestCard, type Decision } from './ChangeRequestCard';

const FILTERS = ['all', 'conflict', 'pending', 'applied', 'rejected'] as const;
type Filter = 'all' | ChangeRequestStatus;

/** The campus's requests, conflicts first, and the director's choice on them. */
export function ChangeRequestList({
  subSchoolId,
  canDecide,
}: {
  subSchoolId: string;
  canDecide: boolean;
}) {
  const { t } = useTranslation();
  const { data: requests = [], isLoading, isError } = useChangeRequests(subSchoolId);
  const decide = useDecideChangeRequest(subSchoolId);
  const [filter, setFilter] = useState<Filter>('all');
  // The request as the director saw it when choosing: a refresh behind the
  // dialog must not change which version they are deciding on.
  const [choice, setChoice] = useState<{ request: ChangeRequest; decision: Decision } | null>(null);
  const [note, setNote] = useState('');

  const shown = requests
    .filter((request) => filter === 'all' || request.status === filter)
    .sort((a, b) => Number(b.status === 'conflict') - Number(a.status === 'conflict'));
  const count = (value: Filter) =>
    value === 'all' ? requests.length : requests.filter((r) => r.status === value).length;

  const close = () => {
    setChoice(null);
    setNote('');
  };

  const confirm = () => {
    if (!choice) return;
    const { request, decision } = choice;
    const common = { id: request.id, note: note.trim() || undefined };
    decide.mutate(
      decision === 'apply'
        ? { ...common, decision, currentVersion: request.current?.version ?? 0 }
        : { ...common, decision },
      {
        onSuccess: () => toast.success(t(`changeRequests.decide.done.${decision}`)),
        // Closed after a refusal too: the values shown are no longer right.
        onSettled: close,
      },
    );
  };

  if (isLoading) return <Spinner />;
  if (isError) {
    return <p className="text-sm text-destructive">{t('changeRequests.loadFailed')}</p>;
  }

  return (
    <div className="space-y-4">
      <Tabs
        value={filter}
        onValueChange={(value) => setFilter(value as Filter)}
        // Scrolls on a phone rather than wrapping over the cards.
        className="overflow-x-auto"
      >
        <TabsList>
          {FILTERS.map((value) => (
            <TabsTrigger key={value} value={value}>
              {t(value === 'all' ? 'changeRequests.all' : `changeRequests.status.${value}`)} (
              {count(value)})
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('changeRequests.empty')}</p>
      ) : (
        shown.map((request) => (
          <ChangeRequestCard
            key={request.id}
            request={request}
            canDecide={canDecide}
            onDecide={(decision) => setChoice({ request, decision })}
          />
        ))
      )}

      <Dialog open={!!choice} onOpenChange={(open) => !open && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{choice && t(`changeRequests.decide.${choice.decision}`)}</DialogTitle>
            <DialogDescription>
              {choice && t(`changeRequests.decide.explain.${choice.decision}`)}
            </DialogDescription>
          </DialogHeader>
          <div>
            <Label htmlFor="decision-note" className="mb-1.5">
              {t('changeRequests.decide.note')}
            </Label>
            <Textarea
              id="decision-note"
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={close}>
              {t('changeRequests.cancel')}
            </Button>
            <Button onClick={confirm} disabled={decide.isPending}>
              {decide.isPending && <Spinner />}
              {t('changeRequests.decide.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

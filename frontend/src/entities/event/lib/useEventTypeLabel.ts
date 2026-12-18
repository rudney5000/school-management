import { useTranslation } from '@shared/lib';
import type { EventType } from '../model/types';

/** The name of an event type in the language of the interface. */
export const useEventTypeLabel = () => {
  const { t } = useTranslation();
  return (type: EventType) => t(`dashboard.events.types.${type}`);
};

import { Avatar, AvatarFallback, AvatarImage } from '@shared/ui';
import { cn, getInitials } from '@shared/lib';
import { usePersonPhoto } from '@entities/account-photo/lib/useAccountPhoto';
import type { PersonKind } from '@entities/account-photo/api/account-photo.api';

type Props = {
  kind: PersonKind;
  person: { id: string; firstName: string; lastName: string; hasPhoto?: boolean };
  className?: string;
  fallbackClassName?: string;
};

/** The photo of a teacher or a parent, or their initials: never the face of somebody else. */
export function PersonAvatar({ kind, person, className, fallbackClassName }: Props) {
  const { data: photo } = usePersonPhoto(kind, person.id, person.hasPhoto);
  const name = `${person.firstName} ${person.lastName}`;
  return (
    <Avatar className={className}>
      {photo && <AvatarImage src={photo} alt={name} />}
      <AvatarFallback
        className={cn('bg-brand/10 text-brand-ink text-xs font-semibold', fallbackClassName)}
      >
        {getInitials(name)}
      </AvatarFallback>
    </Avatar>
  );
}

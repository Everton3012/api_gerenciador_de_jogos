import { ForbiddenException } from '@nestjs/common';
import type { I18nService } from 'nestjs-i18n';
import type { User } from '../../users/entities/user.entity';
import { UserRole } from '../../users/enums';

export function assertOwnerOrAdmin(
  ownerId: string | null | undefined,
  currentUser: User,
  i18n: I18nService,
  lang?: string,
): void {
  const isAdmin = currentUser.role === UserRole.ADMIN;
  const isOwner = Boolean(ownerId) && ownerId === currentUser.id;

  if (!isAdmin && !isOwner) {
    throw new ForbiddenException(
      i18n.translate('auth.ACCESS_DENIED', { lang }),
    );
  }
}

import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { User } from '../../users/entities/user.entity';

@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  override handleRequest<TUser = User | null>(
    _err: unknown,
    user: TUser | false,
  ): TUser | null {
    return user || null;
  }
}

import {
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthGuard } from '@nestjs/passport';
import type { Request } from 'express';
import { isOAuthProviderConfigured } from '../helpers/oauth-config.helper';
import { buildOAuthStateOption } from '../helpers/oauth-state.helper';

@Injectable()
export class GoogleAuthGuard extends AuthGuard('google') {
  constructor(private readonly configService: ConfigService) {
    super();
  }

  canActivate(context: ExecutionContext) {
    if (!isOAuthProviderConfigured(this.configService, 'GOOGLE')) {
      throw new ServiceUnavailableException(
        'Google OAuth is not configured in this environment',
      );
    }
    return super.canActivate(context);
  }

  getAuthenticateOptions(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<Request>();
    return buildOAuthStateOption(req);
  }
}

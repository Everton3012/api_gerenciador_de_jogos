import {
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthGuard } from '@nestjs/passport';
import { isOAuthProviderConfigured } from '../helpers/oauth-config.helper';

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
}

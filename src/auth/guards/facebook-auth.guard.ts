import {
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthGuard } from '@nestjs/passport';
import { isOAuthProviderConfigured } from '../helpers/oauth-config.helper';

@Injectable()
export class FacebookAuthGuard extends AuthGuard('facebook') {
  constructor(private readonly configService: ConfigService) {
    super();
  }

  canActivate(context: ExecutionContext) {
    if (!isOAuthProviderConfigured(this.configService, 'FACEBOOK')) {
      throw new ServiceUnavailableException(
        'Facebook OAuth is not configured in this environment',
      );
    }
    return super.canActivate(context);
  }
}

import {
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthGuard } from '@nestjs/passport';
import { isOAuthProviderConfigured } from '../helpers/oauth-config.helper';

@Injectable()
export class DiscordAuthGuard extends AuthGuard('discord') {
  constructor(private readonly configService: ConfigService) {
    super();
  }

  canActivate(context: ExecutionContext) {
    if (!isOAuthProviderConfigured(this.configService, 'DISCORD')) {
      throw new ServiceUnavailableException(
        'Discord OAuth is not configured in this environment',
      );
    }
    return super.canActivate(context);
  }
}

import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { I18nService } from 'nestjs-i18n';
import { UsersService } from '../../users/users.service';
import type { User } from '../../users/entities/user.entity';

export interface JwtTokenPayload {
  sub: string;
  email: string;
  role: string;
  plan: string;
  type: 'access' | 'refresh';
  jti?: string;
  iat?: number;
  exp?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly usersService: UsersService,
    private readonly i18n: I18nService,
  ) {
    const jwtSecret = configService.get<string>('JWT_SECRET');

    if (!jwtSecret) {
      throw new Error('JWT_SECRET is not defined in the configuration');
    }

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: jwtSecret,
    });
  }

  async validate(payload: JwtTokenPayload): Promise<User> {
    if (payload.type !== 'access') {
      throw new UnauthorizedException(
        this.i18n.translate('auth.INVALID_TOKEN'),
      );
    }

    try {
      const user = await this.usersService.findOne(payload.sub);

      if (!user || !user.isActive) {
        throw new UnauthorizedException(
          this.i18n.translate('auth.UNAUTHORIZED'),
        );
      }

      return user;
    } catch {
      throw new UnauthorizedException(
        this.i18n.translate('auth.INVALID_TOKEN'),
      );
    }
  }
}

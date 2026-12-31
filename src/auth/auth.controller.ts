import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { I18nLang, I18nService } from 'nestjs-i18n';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { AuthResponseDto } from './dto/auth-response.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { OAuthExchangeDto } from './dto/oauth-exchange.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { GoogleAuthGuard } from './guards/google-auth.guard';
import { FacebookAuthGuard } from './guards/facebook-auth.guard';
import { DiscordAuthGuard } from './guards/discord-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import { appendQueryParams } from '../common/utils/redirect.util';
import { resolveOAuthCallbackRedirect } from './helpers/oauth-state.helper';
import { User } from '../users/entities/user.entity';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
    private readonly i18n: I18nService,
  ) {}

  @Post('register')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'Registrar novo usuário' })
  @ApiResponse({
    status: 201,
    description: 'Usuário criado com sucesso',
    type: AuthResponseDto,
  })
  @ApiResponse({ status: 409, description: 'Email já existe' })
  async register(
    @Body() registerDto: RegisterDto,
    @I18nLang() lang: string,
  ): Promise<AuthResponseDto> {
    return this.authService.register(registerDto, lang);
  }

  @Post('login')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Login com email e senha' })
  @ApiResponse({ status: 200, description: 'Login realizado com sucesso' })
  @ApiResponse({ status: 400, description: 'Dados inválidos' })
  @ApiResponse({ status: 401, description: 'Credenciais inválidas' })
  login(@Body() loginDto: LoginDto, @I18nLang() lang: string) {
    return this.authService.login(loginDto, lang);
  }

  @Get('google')
  @UseGuards(GoogleAuthGuard)
  @ApiOperation({ summary: 'Iniciar login com Google (opcional via env)' })
  @ApiResponse({ status: 302, description: 'Redireciona para Google OAuth' })
  @ApiResponse({ status: 503, description: 'Google OAuth não configurado' })
  googleAuth(): void {
    // Guard redireciona automaticamente
  }

  @Get('google/callback')
  @UseGuards(GoogleAuthGuard)
  @ApiOperation({ summary: 'Callback do Google OAuth' })
  @ApiResponse({
    status: 302,
    description: 'Redireciona para frontend com código temporário de troca',
  })
  async googleAuthCallback(
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    await this.handleOAuthCallback(req.user as User, req, res);
  }

  @Get('facebook')
  @UseGuards(FacebookAuthGuard)
  @ApiOperation({ summary: 'Iniciar login com Facebook (opcional via env)' })
  @ApiResponse({ status: 302, description: 'Redireciona para Facebook OAuth' })
  @ApiResponse({ status: 503, description: 'Facebook OAuth não configurado' })
  facebookAuth(): void {
    // Guard redireciona automaticamente
  }

  @Get('facebook/callback')
  @UseGuards(FacebookAuthGuard)
  @ApiOperation({ summary: 'Callback do Facebook OAuth' })
  @ApiResponse({
    status: 302,
    description: 'Redireciona para frontend com código temporário de troca',
  })
  async facebookAuthCallback(
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    await this.handleOAuthCallback(req.user as User, req, res);
  }

  @Get('discord')
  @UseGuards(DiscordAuthGuard)
  @ApiOperation({ summary: 'Iniciar login com Discord (opcional via env)' })
  @ApiResponse({ status: 302, description: 'Redireciona para Discord OAuth' })
  @ApiResponse({ status: 503, description: 'Discord OAuth não configurado' })
  discordAuth(): void {
    // Guard redireciona automaticamente
  }

  @Get('discord/callback')
  @UseGuards(DiscordAuthGuard)
  @ApiOperation({ summary: 'Callback do Discord OAuth' })
  @ApiResponse({
    status: 302,
    description: 'Redireciona para frontend com código temporário de troca',
  })
  async discordAuthCallback(
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    await this.handleOAuthCallback(req.user as User, req, res);
  }

  @Post('oauth/exchange')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Trocar código temporário OAuth por tokens JWT',
  })
  @ApiResponse({ status: 200, description: 'Tokens emitidos com sucesso' })
  @ApiResponse({ status: 401, description: 'Código inválido ou expirado' })
  async exchangeOAuthCode(
    @Body() dto: OAuthExchangeDto,
    @I18nLang() lang: string,
  ) {
    return this.authService.exchangeOAuthCode(dto.code, lang);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Obter dados do usuário autenticado' })
  @ApiResponse({ status: 200, description: 'Dados do usuário' })
  @ApiResponse({ status: 401, description: 'Não autorizado' })
  getProfile(@CurrentUser() user: User) {
    const { password: _password, ...sanitized } = user;
    void _password;
    return sanitized;
  }

  @Post('refresh')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Renovar access token usando refresh token' })
  @ApiResponse({ status: 200, description: 'Token renovado com sucesso' })
  @ApiResponse({ status: 401, description: 'Token inválido ou revogado' })
  async refresh(
    @Body() refreshTokenDto: RefreshTokenDto,
    @I18nLang() lang: string,
  ) {
    return this.authService.refreshToken(refreshTokenDto.refresh_token, lang);
  }

  @Post('logout')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revogar refresh token (logout)' })
  @ApiResponse({ status: 200, description: 'Logout realizado com sucesso' })
  async logout(
    @Body() refreshTokenDto: RefreshTokenDto,
    @I18nLang() lang: string,
  ) {
    await this.authService.logout(refreshTokenDto.refresh_token);
    return {
      message: this.i18n.translate('auth.LOGOUT_SUCCESS', { lang }),
    };
  }

  @Post('forgot-password')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Solicitar token one-time de redefinição de senha (retorna sandboxResetToken fora de produção)',
  })
  @ApiResponse({ status: 200, description: 'Instruções enviadas (se existir)' })
  forgotPassword(@Body() dto: ForgotPasswordDto, @I18nLang() lang: string) {
    return this.authService.requestPasswordReset(dto.email, lang);
  }

  @Post('reset-password')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Redefinir senha usando token one-time de recuperação',
  })
  @ApiResponse({ status: 200, description: 'Senha redefinida com sucesso' })
  @ApiResponse({ status: 400, description: 'Token inválido ou expirado' })
  resetPassword(@Body() dto: ResetPasswordDto, @I18nLang() lang: string) {
    return this.authService.resetPassword(dto.token, dto.newPassword, lang);
  }

  private async handleOAuthCallback(
    user: User,
    req: Request,
    res: Response,
  ): Promise<void> {
    const frontendUrl = (
      this.configService.get<string>('FRONTEND_URL') || 'http://localhost:3001'
    )
      .trim()
      .replace(/\/+$/, '');
    const defaultCallbackUrl = `${frontendUrl}/auth/callback`;
    const targetUrl = resolveOAuthCallbackRedirect(
      req.query?.state,
      defaultCallbackUrl,
    );

    try {
      const code = await this.authService.createOAuthExchangeCode(user);
      res.redirect(appendQueryParams(targetUrl, { code }));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'OAuth authentication failed';
      res.redirect(appendQueryParams(`${frontendUrl}/auth/error`, { message }));
    }
  }
}

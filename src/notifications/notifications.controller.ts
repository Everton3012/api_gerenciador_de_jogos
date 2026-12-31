import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { I18nLang } from 'nestjs-i18n';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { User } from '../users/entities/user.entity';
import {
  RegisterDeviceTokenDto,
  UnregisterDeviceTokenDto,
} from './dto/register-device-token.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@Controller('notifications')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({
    summary: 'Listar notificações do usuário autenticado (com unreadCount)',
  })
  @ApiResponse({ status: 200, description: 'Lista paginada de notificações' })
  findMine(@CurrentUser() user: User, @Query() query: PaginationQueryDto) {
    return this.notificationsService.findMine(user.id, query);
  }

  @Get('devices')
  @ApiOperation({
    summary:
      'Listar dispositivos mobile registrados para Push Notifications do usuário autenticado',
  })
  @ApiResponse({ status: 200, description: 'Dispositivos ativos do usuário' })
  listDevices(@CurrentUser() user: User) {
    return this.notificationsService.listDevices(user.id);
  }

  @Post('devices')
  @ApiOperation({
    summary:
      'Registrar ou atualizar token de dispositivo mobile (FCM, Expo Push ou APNs)',
  })
  @ApiResponse({ status: 201, description: 'Dispositivo registrado' })
  registerDevice(
    @Body() dto: RegisterDeviceTokenDto,
    @CurrentUser() user: User,
  ) {
    return this.notificationsService.registerDevice(user.id, dto);
  }

  @Post('devices/unregister')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Desativar token push do dispositivo (recomendado no logout do app)',
  })
  @ApiResponse({ status: 200, description: 'Status de desativação do token' })
  unregisterDevice(
    @Body() dto: UnregisterDeviceTokenDto,
    @CurrentUser() user: User,
  ) {
    return this.notificationsService.unregisterDeviceByToken(
      user.id,
      dto.token,
    );
  }

  @Delete('devices/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remover dispositivo registrado por ID' })
  @ApiResponse({ status: 204, description: 'Dispositivo removido' })
  removeDevice(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.notificationsService.removeDevice(id, user.id, lang);
  }

  @Patch('read-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Marcar todas as notificações como lidas' })
  markAllAsRead(@CurrentUser() user: User) {
    return this.notificationsService.markAllAsRead(user.id);
  }

  @Patch(':id/read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Marcar uma notificação como lida' })
  markAsRead(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.notificationsService.markAsRead(id, user.id, lang);
  }
}

import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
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
  ApiHeader,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { I18nLang, I18nService } from 'nestjs-i18n';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ChangePlanDto } from './dto/change-plan.dto';
import { FilterUsersQueryDto } from './dto/filter-users-query.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from './entities/user.entity';
import { UserPlan, UserRole } from './enums';

@ApiTags('users')
@Controller('users')
@ApiBearerAuth()
@ApiHeader({
  name: 'Accept-Language',
  description: 'Idioma da resposta (pt-br, en, es)',
  required: false,
  example: 'pt-br',
})
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly i18n: I18nService,
  ) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Criar um novo usuário (Admin)' })
  @ApiResponse({ status: 201, description: 'Usuário criado com sucesso' })
  @ApiResponse({ status: 401, description: 'Não autenticado' })
  @ApiResponse({ status: 403, description: 'Sem permissão' })
  @ApiResponse({ status: 409, description: 'Email já existe' })
  @ApiResponse({ status: 400, description: 'Dados inválidos' })
  create(@Body() createUserDto: CreateUserDto, @I18nLang() lang: string) {
    return this.usersService.create(createUserDto, lang);
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Listar todos os usuários paginados (Admin)' })
  @ApiResponse({
    status: 200,
    description: 'Lista paginada de usuários retornada com sucesso',
  })
  @ApiResponse({ status: 401, description: 'Não autenticado' })
  @ApiResponse({ status: 403, description: 'Sem permissão' })
  findAll(@Query() query: FilterUsersQueryDto) {
    return this.usersService.findAll(query);
  }

  @Get('public/:username')
  @ApiOperation({
    summary: 'Perfil gamer público por username (sem dados privados)',
  })
  @ApiResponse({ status: 200, description: 'Perfil público encontrado' })
  @ApiResponse({ status: 404, description: 'Perfil não encontrado ou privado' })
  getPublicProfile(
    @Param('username') username: string,
    @I18nLang() lang: string,
  ) {
    return this.usersService.findPublicProfile(username, lang);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Obter perfil do usuário autenticado' })
  @ApiResponse({
    status: 200,
    description: 'Perfil do usuário retornado com sucesso',
  })
  @ApiResponse({ status: 401, description: 'Não autenticado' })
  getProfile(@CurrentUser() user: User) {
    return user;
  }

  @Get('me/activity')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary:
      'Linha do tempo unificada de atividades recentes do usuário (sessões, ingressos, torneios, comentários, assinaturas)',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    example: 20,
    description: 'Quantidade de itens (1..50)',
  })
  @ApiResponse({ status: 200, description: 'Feed cronológico de atividades' })
  getMyActivity(@CurrentUser() user: User, @Query('limit') limit?: string) {
    return this.usersService.getMyActivity(user.id, limit ? Number(limit) : 20);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Buscar usuário por ID (Admin ou próprio usuário)' })
  @ApiResponse({ status: 200, description: 'Usuário encontrado' })
  @ApiResponse({ status: 401, description: 'Não autenticado' })
  @ApiResponse({ status: 403, description: 'Sem permissão' })
  @ApiResponse({ status: 404, description: 'Usuário não encontrado' })
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() currentUser: User,
    @I18nLang() lang: string,
  ) {
    if (currentUser.role !== UserRole.ADMIN && currentUser.id !== id) {
      throw new ForbiddenException(
        this.i18n.translate('auth.ACCESS_DENIED', { lang }),
      );
    }

    return this.usersService.findOne(id, lang);
  }

  @Patch('me')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Atualizar perfil do usuário autenticado' })
  @ApiResponse({ status: 200, description: 'Perfil atualizado com sucesso' })
  @ApiResponse({ status: 400, description: 'Dados inválidos' })
  @ApiResponse({ status: 401, description: 'Não autenticado' })
  updateProfile(
    @CurrentUser() user: User,
    @Body() updateProfileDto: UpdateProfileDto,
    @I18nLang() lang: string,
  ) {
    return this.usersService.update(user.id, updateProfileDto, lang);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Atualizar usuário por ID (Admin)' })
  @ApiResponse({ status: 200, description: 'Usuário atualizado com sucesso' })
  @ApiResponse({ status: 401, description: 'Não autenticado' })
  @ApiResponse({ status: 403, description: 'Sem permissão' })
  @ApiResponse({ status: 404, description: 'Usuário não encontrado' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateUserDto: UpdateUserDto,
    @I18nLang() lang: string,
  ) {
    return this.usersService.update(id, updateUserDto, lang);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Deletar usuário (soft delete, Admin)' })
  @ApiResponse({ status: 204, description: 'Usuário deletado com sucesso' })
  @ApiResponse({ status: 401, description: 'Não autenticado' })
  @ApiResponse({ status: 403, description: 'Sem permissão' })
  @ApiResponse({ status: 404, description: 'Usuário não encontrado' })
  remove(@Param('id', ParseUUIDPipe) id: string, @I18nLang() lang: string) {
    return this.usersService.remove(id, lang);
  }

  @Post('me/change-password')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Alterar senha do usuário autenticado' })
  @ApiResponse({ status: 200, description: 'Senha alterada com sucesso' })
  @ApiResponse({ status: 400, description: 'Senha atual incorreta' })
  @ApiResponse({ status: 401, description: 'Não autenticado' })
  async changePassword(
    @CurrentUser() user: User,
    @Body() changePasswordDto: ChangePasswordDto,
    @I18nLang() lang: string,
  ) {
    await this.usersService.changePassword(
      user.id,
      changePasswordDto.oldPassword,
      changePasswordDto.newPassword,
      lang,
    );
    return {
      message: this.i18n.translate('users.PASSWORD_CHANGED', { lang }),
    };
  }

  @Patch(':id/plan')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Alterar plano do usuário (Admin)' })
  @ApiResponse({ status: 200, description: 'Plano alterado com sucesso' })
  @ApiResponse({ status: 400, description: 'Usuário já está nesse plano' })
  @ApiResponse({ status: 403, description: 'Sem permissão' })
  @ApiResponse({ status: 404, description: 'Usuário não encontrado' })
  changePlan(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() changePlanDto: ChangePlanDto,
    @CurrentUser() currentUser: User,
    @I18nLang() lang: string,
  ) {
    if (changePlanDto.plan === UserPlan.ENTERPRISE) {
      return this.usersService.upgradeToEnterprise(
        id,
        currentUser.role,
        lang,
        currentUser.id,
      );
    }
    return this.usersService.changePlan(
      id,
      changePlanDto.plan,
      lang,
      currentUser.id,
    );
  }
}

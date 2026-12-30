import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { UserRole } from '../users/enums';
import { AuditService } from './audit.service';
import { FilterAuditLogsQueryDto } from './dto/filter-audit-logs-query.dto';

@ApiTags('audit')
@Controller('audit-logs')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@ApiBearerAuth()
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @ApiOperation({
    summary: 'Consultar logs de auditoria financeira e administrativa (Admin)',
  })
  @ApiResponse({ status: 200, description: 'Lista paginada de eventos' })
  findAll(@Query() filter: FilterAuditLogsQueryDto) {
    return this.auditService.findAll(filter);
  }
}

import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { TournamentFormat, TournamentStatus } from '../enums';

export class FilterTournamentsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Filtrar por UUID do jogo' })
  @IsOptional()
  @IsUUID('4')
  gameId?: string;

  @ApiPropertyOptional({ enum: TournamentFormat })
  @IsOptional()
  @IsEnum(TournamentFormat)
  format?: TournamentFormat;

  @ApiPropertyOptional({ enum: TournamentStatus })
  @IsOptional()
  @IsEnum(TournamentStatus)
  status?: TournamentStatus;
}

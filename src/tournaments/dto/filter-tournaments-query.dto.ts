import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { SortOrder } from '../../common/dto/sort-order.enum';
import { TournamentFormat, TournamentStatus } from '../enums';

export enum TournamentSortBy {
  CREATED_AT = 'createdAt',
  NAME = 'name',
  START_DATE = 'startDate',
}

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

  @ApiPropertyOptional({
    example: 'copa',
    description: 'Busca parcial por nome ou descrição',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    enum: TournamentSortBy,
    default: TournamentSortBy.CREATED_AT,
  })
  @IsOptional()
  @IsEnum(TournamentSortBy)
  sortBy?: TournamentSortBy = TournamentSortBy.CREATED_AT;

  @ApiPropertyOptional({ enum: SortOrder, default: SortOrder.DESC })
  @IsOptional()
  @IsEnum(SortOrder)
  sortOrder?: SortOrder = SortOrder.DESC;
}

import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { SortOrder } from '../../common/dto/sort-order.enum';
import { MatchStatus } from '../enums';

export enum MatchSortBy {
  CREATED_AT = 'createdAt',
  UPDATED_AT = 'updatedAt',
  STATUS = 'status',
}

export class FilterMatchesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Filtrar por UUID do jogo' })
  @IsOptional()
  @IsUUID('4')
  gameId?: string;

  @ApiPropertyOptional({ enum: MatchStatus })
  @IsOptional()
  @IsEnum(MatchStatus)
  status?: MatchStatus;

  @ApiPropertyOptional({
    description:
      'Se true, retorna apenas partidas criadas pelo usuário autenticado',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }): unknown =>
    value === 'true' || value === true
      ? true
      : value === 'false' || value === false
        ? false
        : value,
  )
  @IsBoolean()
  mine?: boolean;

  @ApiPropertyOptional({ enum: MatchSortBy, default: MatchSortBy.CREATED_AT })
  @IsOptional()
  @IsEnum(MatchSortBy)
  sortBy?: MatchSortBy = MatchSortBy.CREATED_AT;

  @ApiPropertyOptional({ enum: SortOrder, default: SortOrder.DESC })
  @IsOptional()
  @IsEnum(SortOrder)
  sortOrder?: SortOrder = SortOrder.DESC;
}

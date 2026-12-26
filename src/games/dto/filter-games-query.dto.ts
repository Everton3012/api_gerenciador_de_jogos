import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { SortOrder } from '../../common/dto/sort-order.enum';
import { GameCategory, ScoringType } from '../enums';

export enum GameSortBy {
  NAME = 'name',
  CREATED_AT = 'createdAt',
  CATEGORY = 'category',
  MIN_PLAYERS = 'minPlayers',
}

export class FilterGamesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: GameCategory })
  @IsOptional()
  @IsEnum(GameCategory)
  category?: GameCategory;

  @ApiPropertyOptional({ enum: ScoringType })
  @IsOptional()
  @IsEnum(ScoringType)
  scoringType?: ScoringType;

  @ApiPropertyOptional({
    example: 'futebol',
    description: 'Busca parcial por nome ou descrição',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: GameSortBy, default: GameSortBy.NAME })
  @IsOptional()
  @IsEnum(GameSortBy)
  sortBy?: GameSortBy = GameSortBy.NAME;

  @ApiPropertyOptional({ enum: SortOrder, default: SortOrder.ASC })
  @IsOptional()
  @IsEnum(SortOrder)
  sortOrder?: SortOrder = SortOrder.ASC;
}

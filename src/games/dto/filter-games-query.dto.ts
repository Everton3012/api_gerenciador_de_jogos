import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { GameCategory, ScoringType } from '../enums';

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
}

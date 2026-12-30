import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { GameCategory } from '../../games/enums';

export class RankingsQueryDto {
  @ApiPropertyOptional({ description: 'Filtrar ranking por UUID do jogo' })
  @IsOptional()
  @IsUUID('4')
  gameId?: string;

  @ApiPropertyOptional({ enum: GameCategory })
  @IsOptional()
  @IsEnum(GameCategory)
  category?: GameCategory;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 20;
}

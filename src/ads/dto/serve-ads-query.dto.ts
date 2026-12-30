import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { GameCategory } from '../../games/enums';
import { AdSlot } from '../enums';

export class ServeAdsQueryDto {
  @ApiProperty({ enum: AdSlot, example: AdSlot.HOME_BANNER })
  @IsEnum(AdSlot)
  slot: AdSlot;

  @ApiPropertyOptional({ enum: GameCategory })
  @IsOptional()
  @IsEnum(GameCategory)
  category?: GameCategory;

  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 5 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  limit?: number = 1;
}

import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { GameCategory } from '../../games/enums';
import { AdCampaignStatus, AdSlot } from '../enums';

export class FilterAdsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: AdSlot })
  @IsOptional()
  @IsEnum(AdSlot)
  slot?: AdSlot;

  @ApiPropertyOptional({ enum: AdCampaignStatus })
  @IsOptional()
  @IsEnum(AdCampaignStatus)
  status?: AdCampaignStatus;

  @ApiPropertyOptional({ enum: GameCategory })
  @IsOptional()
  @IsEnum(GameCategory)
  targetCategory?: GameCategory;
}

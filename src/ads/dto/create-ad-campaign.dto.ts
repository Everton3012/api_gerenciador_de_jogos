import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { GameCategory } from '../../games/enums';
import { AdCampaignStatus, AdSlot } from '../enums';

export class CreateAdCampaignDto {
  @ApiProperty({ example: 'Promoção Headset Pro Gamer' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  title: string;

  @ApiProperty({ example: 'Loja Gamer XYZ' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  advertiserName: string;

  @ApiProperty({ enum: AdSlot, example: AdSlot.HOME_BANNER })
  @IsEnum(AdSlot)
  slot: AdSlot;

  @ApiPropertyOptional({ enum: GameCategory })
  @IsOptional()
  @IsEnum(GameCategory)
  targetCategory?: GameCategory;

  @ApiProperty({ example: 'https://cdn.exemplo.com/banners/headset.jpg' })
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(500)
  imageUrl: string;

  @ApiProperty({ example: 'https://lojagamer.exemplo.com/promo' })
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(500)
  targetUrl: string;

  @ApiPropertyOptional({ example: 'Aproveitar oferta' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  ctaText?: string;

  @ApiPropertyOptional({
    enum: AdCampaignStatus,
    default: AdCampaignStatus.DRAFT,
  })
  @IsOptional()
  @IsEnum(AdCampaignStatus)
  status?: AdCampaignStatus = AdCampaignStatus.DRAFT;

  @ApiPropertyOptional({ example: 10, default: 1, minimum: 1, maximum: 100 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  priority?: number = 1;

  @ApiPropertyOptional({ example: '2027-01-01T00:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  startsAt?: string;

  @ApiPropertyOptional({ example: '2027-02-01T00:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  endsAt?: string;
}

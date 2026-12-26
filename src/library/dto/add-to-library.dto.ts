import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { LibraryStatus } from '../enums/library-status.enum';

export class AddToLibraryDto {
  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'UUID do jogo no catálogo global (/games)',
  })
  @IsUUID('4')
  gameId: string;

  @ApiPropertyOptional({
    enum: LibraryStatus,
    default: LibraryStatus.BACKLOG,
  })
  @IsOptional()
  @IsEnum(LibraryStatus)
  status?: LibraryStatus = LibraryStatus.BACKLOG;

  @ApiPropertyOptional({
    example: 'PC',
    description: 'Plataforma ou local onde o usuário joga',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  platform?: string;

  @ApiPropertyOptional({ example: 5, minimum: 1, maximum: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  personalRating?: number;

  @ApiPropertyOptional({ example: 120, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  playtimeMinutes?: number = 0;

  @ApiPropertyOptional({ example: 45, minimum: 0, maximum: 100 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  progressPercent?: number = 0;

  @ApiPropertyOptional({ example: true, default: false })
  @IsOptional()
  @IsBoolean()
  isFavorite?: boolean = false;

  @ApiPropertyOptional({ example: 'Excelente para jogar em equipe às quintas' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

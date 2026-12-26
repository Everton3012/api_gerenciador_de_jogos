import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { SortOrder } from '../../common/dto/sort-order.enum';
import { LibraryStatus } from '../enums/library-status.enum';

export enum LibrarySortBy {
  UPDATED_AT = 'updatedAt',
  CREATED_AT = 'createdAt',
  PERSONAL_RATING = 'personalRating',
  PLAYTIME_MINUTES = 'playtimeMinutes',
  PROGRESS_PERCENT = 'progressPercent',
}

export class FilterLibraryQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: LibraryStatus })
  @IsOptional()
  @IsEnum(LibraryStatus)
  status?: LibraryStatus;

  @ApiPropertyOptional({ description: 'Filtrar apenas jogos favoritos' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }): unknown =>
    value === 'true' || value === true
      ? true
      : value === 'false' || value === false
        ? false
        : value,
  )
  @IsBoolean()
  isFavorite?: boolean;

  @ApiPropertyOptional({ example: 'PC' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  platform?: string;

  @ApiPropertyOptional({
    example: 'valorant',
    description: 'Busca parcial pelo nome do jogo',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    enum: LibrarySortBy,
    default: LibrarySortBy.UPDATED_AT,
  })
  @IsOptional()
  @IsEnum(LibrarySortBy)
  sortBy?: LibrarySortBy = LibrarySortBy.UPDATED_AT;

  @ApiPropertyOptional({ enum: SortOrder, default: SortOrder.DESC })
  @IsOptional()
  @IsEnum(SortOrder)
  sortOrder?: SortOrder = SortOrder.DESC;
}

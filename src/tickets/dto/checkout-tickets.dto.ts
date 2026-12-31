import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CheckoutTicketsDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  @IsUUID('4')
  batchId: string;

  @ApiProperty({ example: 2, minimum: 1, maximum: 10 })
  @IsInt()
  @Min(1)
  @Max(10)
  quantity: number;

  @ApiPropertyOptional({
    example: 'jogosapp://billing',
    description:
      'URL base de retorno opcional (deep link mobile whitelisted em MOBILE_ALLOWED_REDIRECT_URIS)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  returnUrl?: string;
}

import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class EntryCheckoutDto {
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

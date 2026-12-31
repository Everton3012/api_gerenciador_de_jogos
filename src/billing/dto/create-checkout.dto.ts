import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { normalizeUppercase } from '../../common/utils/transform.util';
import { UserPlan } from '../../users/enums';

export class CreateCheckoutDto {
  @ApiProperty({
    enum: [UserPlan.BASIC, UserPlan.PRO],
    example: UserPlan.PRO,
    description: 'Plano pago para assinatura mensal via Mercado Pago',
  })
  @IsString()
  @IsIn([UserPlan.BASIC, UserPlan.PRO])
  planId: string;

  @ApiPropertyOptional({
    example: 'LANCAMENTO20',
    description: 'Cupom promocional opcional',
  })
  @IsOptional()
  @Transform(normalizeUppercase)
  @IsString()
  @MaxLength(40)
  couponCode?: string;

  @ApiPropertyOptional({
    example: 'jogosapp://billing',
    description:
      'URL base de retorno opcional (deep link mobile whitelisted em MOBILE_ALLOWED_REDIRECT_URIS ou URL web)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  returnUrl?: string;
}

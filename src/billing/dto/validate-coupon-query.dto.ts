import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { normalizeUppercase } from '../../common/utils/transform.util';
import { UserPlan } from '../../users/enums';

export class ValidateCouponQueryDto {
  @ApiProperty({ example: 'LANCAMENTO20' })
  @Transform(normalizeUppercase)
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  code: string;

  @ApiProperty({ enum: [UserPlan.BASIC, UserPlan.PRO], example: UserPlan.PRO })
  @IsString()
  @IsIn([UserPlan.BASIC, UserPlan.PRO])
  planId: string;
}

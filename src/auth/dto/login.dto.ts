import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, IsNotEmpty } from 'class-validator';
import { normalizeLowercase } from '../../common/utils/transform.util';

export class LoginDto {
  @ApiProperty({ example: 'joao@example.com' })
  @Transform(normalizeLowercase)
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({ example: 'SenhaSegura123!' })
  @IsString()
  @IsNotEmpty()
  password: string;
}

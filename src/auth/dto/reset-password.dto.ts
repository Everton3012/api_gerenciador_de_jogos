import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class ResetPasswordDto {
  @ApiProperty({
    example: 'a1b2c3d4e5f6...',
    description: 'Token one-time de redefinição enviado ao usuário',
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(16)
  token: string;

  @ApiProperty({ example: 'NovaSenhaForte123!' })
  @IsString()
  @IsNotEmpty()
  @MinLength(6)
  @MaxLength(128)
  newPassword: string;
}

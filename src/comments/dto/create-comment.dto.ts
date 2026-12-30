import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { CommentTargetType } from '../enums/comment-target-type.enum';

export class CreateCommentDto {
  @ApiProperty({
    enum: CommentTargetType,
    example: CommentTargetType.TOURNAMENT,
  })
  @IsEnum(CommentTargetType)
  targetType: CommentTargetType;

  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  @IsUUID('4')
  targetId: string;

  @ApiProperty({ example: 'Que campeonato incrível, bora para a final!' })
  @Transform(({ value }: { value: unknown }): unknown =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  content: string;

  @ApiPropertyOptional({
    example: '550e8400-e29b-41d4-a716-446655440001',
    description: 'UUID do comentário pai (máximo 1 nível de resposta)',
  })
  @IsOptional()
  @IsUUID('4')
  parentId?: string;
}

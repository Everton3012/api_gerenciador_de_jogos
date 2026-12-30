import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { CommentTargetType } from '../enums/comment-target-type.enum';

export class FilterCommentsQueryDto extends PaginationQueryDto {
  @ApiProperty({
    enum: CommentTargetType,
    example: CommentTargetType.TOURNAMENT,
  })
  @IsEnum(CommentTargetType)
  targetType: CommentTargetType;

  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  @IsUUID('4')
  targetId: string;
}

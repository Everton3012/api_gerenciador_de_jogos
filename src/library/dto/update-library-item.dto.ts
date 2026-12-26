import { OmitType, PartialType } from '@nestjs/swagger';
import { AddToLibraryDto } from './add-to-library.dto';

export class UpdateLibraryItemDto extends PartialType(
  OmitType(AddToLibraryDto, ['gameId'] as const),
) {}

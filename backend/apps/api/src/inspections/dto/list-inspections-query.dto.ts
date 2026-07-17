import { IsOptional, IsString } from 'class-validator';

export class ListInspectionsQueryDto {
  @IsOptional()
  @IsString()
  lotId?: string;
}

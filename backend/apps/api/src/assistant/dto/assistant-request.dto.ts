import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsNumber, IsObject, IsOptional, IsString, MinLength, ValidateNested } from 'class-validator';

class AssistantLotDto {
  @IsString()
  id!: string;

  @IsString()
  batchCode!: string;

  @IsString()
  status!: string;

  @IsString()
  species!: string;

  @IsNumber()
  weightKg!: number;

  @IsString()
  @IsOptional()
  originFarm?: string | null;

  @IsString()
  @IsOptional()
  destinationPort?: string | null;

  @IsObject()
  company!: { name: string };

  @IsOptional()
  @IsObject()
  _count?: { inspections?: number; reports?: number; photos?: number };
}

class AssistantContextDto {
  @IsString()
  userName!: string;

  @IsBoolean()
  canWrite!: boolean;

  @IsString()
  activeMode!: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => AssistantLotDto)
  selectedLot?: AssistantLotDto | null;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AssistantLotDto)
  lots!: AssistantLotDto[];

  @IsNumber()
  pendingCount!: number;

  @IsBoolean()
  hasCapturedPhoto!: boolean;
}

export class AssistantChatRequestDto {
  @IsString()
  @MinLength(1)
  message!: string;

  @IsObject()
  @ValidateNested()
  @Type(() => AssistantContextDto)
  context!: AssistantContextDto;
}

class AssistantActionDto {
  @IsString()
  type!: string;

  @IsOptional()
  @IsString()
  lotId?: string;

  @IsOptional()
  @IsString()
  mode?: string;

  @IsOptional()
  @IsObject()
  draft?: Record<string, unknown>;
}

export class AssistantChatResponseDto {
  @IsString()
  text!: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AssistantActionDto)
  actions!: AssistantActionDto[];
}

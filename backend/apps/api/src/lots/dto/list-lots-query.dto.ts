import { LotStatus, ShrimpSpecies } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';

export class ListLotsQueryDto {
  @IsOptional()
  @IsString()
  companyId?: string;

  @IsOptional()
  @IsEnum(LotStatus)
  status?: LotStatus;

  @IsOptional()
  @IsEnum(ShrimpSpecies)
  species?: ShrimpSpecies;
}

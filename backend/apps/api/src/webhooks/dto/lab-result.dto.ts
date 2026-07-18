import { Type } from 'class-transformer';
import {
  LaboratoryConcentrationBasis,
  LaboratoryConcentrationUnit,
  LaboratoryMethodType,
  LaboratorySamplePart,
} from '@prisma/client';
import {
  IsBoolean,
  IsDefined,
  IsEnum,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

class LaboratoryAccreditationDto {
  @IsString()
  @MinLength(1)
  @Matches(/\S/)
  @MaxLength(160)
  body!: string;

  @IsString()
  @MinLength(1)
  @Matches(/\S/)
  @MaxLength(120)
  number!: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @Matches(/\S/)
  @MaxLength(240)
  scope?: string;
}

class LaboratoryIdentityDto {
  @IsString()
  @MinLength(1)
  @Matches(/\S/)
  @MaxLength(200)
  name!: string;

  @IsString()
  @Matches(/^[A-Z]{2}$/)
  countryCode!: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsDefined()
  @ValidateNested()
  @Type(() => LaboratoryAccreditationDto)
  accreditation?: LaboratoryAccreditationDto;
}

class LaboratoryCertificateDto {
  @IsString()
  @MinLength(1)
  @Matches(/\S/)
  @MaxLength(200)
  reference!: string;

  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  sha256!: string;

  @IsISO8601({ strict: true })
  issuedAt!: string;
}

class LaboratorySampleDto {
  @IsString()
  @MinLength(1)
  @Matches(/\S/)
  @MaxLength(160)
  id!: string;

  @IsEnum(LaboratorySamplePart)
  part!: LaboratorySamplePart;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  partDetail?: string;

  @IsISO8601({ strict: true })
  collectedAt!: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  receivedAt?: string;
}

class LaboratoryMethodDto {
  @IsEnum(LaboratoryMethodType)
  type!: LaboratoryMethodType;

  @IsString()
  @MinLength(1)
  @Matches(/\S/)
  @MaxLength(120)
  code!: string;

  @IsString()
  @MinLength(1)
  @Matches(/\S/)
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @Matches(/\S/)
  @MaxLength(120)
  version?: string;
}

class MetabisulfiteAnalysisDto {
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  value!: number;

  @IsEnum(LaboratoryConcentrationUnit)
  unit!: LaboratoryConcentrationUnit;

  @IsEnum(LaboratoryConcentrationBasis)
  basis!: LaboratoryConcentrationBasis;

  @IsDefined()
  @ValidateNested()
  @Type(() => LaboratorySampleDto)
  sample!: LaboratorySampleDto;

  @IsDefined()
  @ValidateNested()
  @Type(() => LaboratoryMethodDto)
  method!: LaboratoryMethodDto;

  @IsISO8601({ strict: true })
  analyzedAt!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  limitOfDetection?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  limitOfQuantification?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  uncertainty?: number;
}

class WssvAnalysisDto {
  @IsBoolean()
  detected!: boolean;

  @IsDefined()
  @ValidateNested()
  @Type(() => LaboratorySampleDto)
  sample!: LaboratorySampleDto;

  @IsDefined()
  @ValidateNested()
  @Type(() => LaboratoryMethodDto)
  method!: LaboratoryMethodDto;

  @IsISO8601({ strict: true })
  analyzedAt!: string;

  @IsString()
  @MinLength(1)
  @Matches(/\S/)
  @MaxLength(120)
  targetGene!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  cycleThreshold?: number;
}

export class LabResultDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  inspectionId!: string;

  @IsDefined()
  @ValidateNested()
  @Type(() => LaboratoryIdentityDto)
  laboratory!: LaboratoryIdentityDto;

  @IsDefined()
  @ValidateNested()
  @Type(() => LaboratoryCertificateDto)
  certificate!: LaboratoryCertificateDto;

  @ValidateIf((_object, value) => value !== undefined)
  @IsDefined()
  @ValidateNested()
  @Type(() => MetabisulfiteAnalysisDto)
  metabisulfite?: MetabisulfiteAnalysisDto;

  @ValidateIf((_object, value) => value !== undefined)
  @IsDefined()
  @ValidateNested()
  @Type(() => WssvAnalysisDto)
  wssv?: WssvAnalysisDto;
}

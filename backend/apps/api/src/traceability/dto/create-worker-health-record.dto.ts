import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateBy,
  ValidateIf,
} from 'class-validator';

const Trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

const IsFitForDeclaredHealth = () =>
  ValidateBy({
    name: 'isFitForDeclaredHealth',
    validator: {
      validate(value: unknown, args) {
        const record = args?.object as CreateWorkerHealthRecordDto | undefined;
        return (
          value !== true ||
          (record !== undefined && !record.hasSymptoms && !record.hasHandWounds)
        );
      },
      defaultMessage: () =>
        'isFitForWork must be false when symptoms or hand wounds are present.',
    },
  });

export class CreateWorkerHealthRecordDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  workerId!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(30)
  @Max(45)
  temperature?: number;

  @IsBoolean()
  hasSymptoms!: boolean;

  @Trim()
  @ValidateIf(
    (record: CreateWorkerHealthRecordDto, value: unknown) =>
      record.hasSymptoms || value !== undefined,
  )
  @IsString()
  @IsNotEmpty()
  symptoms?: string;

  @IsBoolean()
  hasHandWounds!: boolean;

  @Trim()
  @ValidateIf(
    (record: CreateWorkerHealthRecordDto, value: unknown) =>
      record.hasHandWounds || value !== undefined,
  )
  @IsString()
  @IsNotEmpty()
  handWoundsDesc?: string;

  @IsBoolean()
  @IsFitForDeclaredHealth()
  isFitForWork!: boolean;
}

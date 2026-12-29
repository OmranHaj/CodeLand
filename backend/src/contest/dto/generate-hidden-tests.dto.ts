import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export const HIDDEN_TEST_GENERATOR_TYPES = [
  'single_int',
  'two_ints',
  'multiple_ints',
  'int_array',
  'string',
  'matrix',
  'grid',
  'custom',
] as const;

export type HiddenTestGeneratorType = (typeof HIDDEN_TEST_GENERATOR_TYPES)[number];

export class GenerateHiddenTestsDto {
  @IsString()
  @MinLength(1, { message: 'Reference Python solution is required.' })
  @MaxLength(50_000)
  referenceSolution!: string;

  @IsOptional()
  @IsString()
  @MaxLength(50_000)
  bruteForceSolution?: string;

  @IsIn([...HIDDEN_TEST_GENERATOR_TYPES])
  generatorType!: HiddenTestGeneratorType;

  @IsOptional()
  @IsObject()
  params?: Record<string, unknown>;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(30)
  count?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  customInputs?: string[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2_147_483_647)
  seed?: number;
}

export class SelectedHiddenTestInputDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100_000)
  input!: string;

  @IsIn(['edge', 'random', 'large'])
  kind!: 'edge' | 'random' | 'large';

  @IsOptional()
  @IsBoolean()
  checkBrute?: boolean;
}

export class SaveGeneratedHiddenTestsDto {
  @IsString()
  @MinLength(1, { message: 'Reference Python solution is required.' })
  @MaxLength(50_000)
  referenceSolution!: string;

  @IsOptional()
  @IsString()
  @MaxLength(50_000)
  bruteForceSolution?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => SelectedHiddenTestInputDto)
  inputs!: SelectedHiddenTestInputDto[];

  @IsIn(['append', 'replace'])
  mode!: 'append' | 'replace';

  @IsOptional()
  @IsBoolean()
  keepManual?: boolean;
}

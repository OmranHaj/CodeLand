import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class AiJudgeDto {
  @IsString()
  @IsNotEmpty()
  problemText: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200000)
  studentCode: string;

  @IsOptional()
  @IsString()
  @MaxLength(100000)
  customInput?: string;

  @IsString()
  @IsOptional()
  lessonId?: string;

  @IsString()
  @IsOptional()
  levelId?: string;

  @IsString()
  @IsOptional()
  @MaxLength(32)
  language?: string;
}

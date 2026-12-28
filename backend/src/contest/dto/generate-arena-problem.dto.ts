import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { ARENA_XP_TIERS } from '../arena-xp.util.js';

const XP_MESSAGE = `XP must be one of: ${ARENA_XP_TIERS.join(', ')}.`;

const LETTER_WORD_RE = /\p{L}{2,}/gu;
const LETTER_RE = /\p{L}/gu;

/**
 * Fast, free pre-check before spawning Python/AI: rejects numbers/symbols only,
 * fewer than two real words, repeated single word, or repeated character spam.
 * Semantic gibberish is rejected by the LangGraph validate_input node.
 */
export function hasMeaningfulStoryShape(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length < 10) return false;
  const words = (trimmed.match(LETTER_WORD_RE) ?? []).map((w) => w.toLowerCase());
  if (words.length < 2) return false;
  if (new Set(words).size < 2) return false;
  const letters = (trimmed.match(LETTER_RE) ?? []).map((ch) => ch.toLowerCase());
  if (new Set(letters).size < 4) return false;
  return true;
}

@ValidatorConstraint({ name: 'meaningfulStory', async: false })
class MeaningfulStoryConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return hasMeaningfulStoryShape(value);
  }

  defaultMessage(): string {
    return 'Please write a clear story or theme with at least two different words (not just numbers, symbols, or repeated characters).\nيرجى كتابة قصة أو فكرة واضحة بكلمتين مختلفتين على الأقل (وليس أرقاماً أو رموزاً أو تكرار أحرف).';
  }
}

/**
 * Generation always runs the full story pipeline: 6 connected problems, one
 * per XP tier (25, 50, 75, 100, 125, 150).
 */
export class GenerateArenaContestDto {
  @IsString()
  @MinLength(10, {
    message:
      'Describe the story or theme in at least 10 characters.\nيرجى وصف القصة أو الفكرة بـ 10 أحرف على الأقل.',
  })
  @MaxLength(2000)
  @Validate(MeaningfulStoryConstraint)
  description!: string;
}

/** Regenerates a whole 6-problem set; the story defaults to the original one. */
export class RegenerateArenaContestDto {
  @IsOptional()
  @IsString()
  @MinLength(10, {
    message:
      'Describe the story or theme in at least 10 characters.\nيرجى وصف القصة أو الفكرة بـ 10 أحرف على الأقل.',
  })
  @MaxLength(2000)
  @Validate(MeaningfulStoryConstraint)
  description?: string;
}

export class SetArenaProblemXpDto {
  @IsIn([...ARENA_XP_TIERS], { message: XP_MESSAGE })
  xp!: number;
}

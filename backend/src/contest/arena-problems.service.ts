import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ArenaProblem, ArenaProblemAttempt, ArenaProblemStatus, Prisma } from '@prisma/client';
import { spawn } from 'child_process';
import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import { PrismaService } from '../prisma/prisma.service.js';
import { JudgeService } from '../judge/judge.service.js';
import { LearningService } from '../learning/learning.service.js';
import { ArenaContestsService } from './arena-contests.service.js';
import { canCompete, canViewProblems, nextContestWindow } from './arena-contest.util.js';
import {
  ArenaExample,
  ArenaProblemGeneratorService,
  GeneratedArenaProblem,
} from './arena-problem-generator.service.js';
import { calculateEarnedXp, HINT_PENALTY_RATE } from './arena-xp.util.js';
import {
  GenerateArenaContestDto,
  RegenerateArenaContestDto,
} from './dto/generate-arena-problem.dto.js';
import { UpdateArenaProblemDto } from './dto/update-arena-problem.dto.js';
import { ArenaSolutionDto } from './dto/arena-solution.dto.js';
import {
  GenerateHiddenTestsDto,
  SaveGeneratedHiddenTestsDto,
} from './dto/generate-hidden-tests.dto.js';

const INPUT_GENERATOR_PREFIX = '__ARENA_INPUTS__';
const INPUT_GENERATOR_TIMEOUT_MS = 10_000;
const INPUT_GENERATOR_MAX_STDOUT = 5 * 1024 * 1024;
const ARENA_MAX_HIDDEN_TESTS = 30;
const ARENA_MAX_IO_CHARS = 100_000;
const ARENA_MAX_BRUTE_CHECKS = 15;
const ARENA_MAX_EXECUTIONS = 90;

interface GeneratedInputSpec {
  input: string;
  kind: 'edge' | 'random' | 'large';
  check_brute?: boolean;
}

export interface ValidationSummary {
  total: number;
  edge: number;
  random: number;
  large: number;
  bruteChecked: number;
}

/** Every column except the image bytes, for list queries. */
const PROBLEM_SUMMARY_SELECT = {
  id: true,
  status: true,
  xp: true,
  title: true,
  arabicTitle: true,
  difficulty: true,
  difficultyIndex: true,
  difficultyColor: true,
  imageMimeType: true,
  generationMode: true,
  batchId: true,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ArenaProblemSelect;

type ArenaVerdict =
  | 'Accepted'
  | 'Wrong Answer'
  | 'Compilation Error'
  | 'Run Time Error'
  | 'Time Limit Exceeded'
  | 'Memory Limit Exceeded';

@Injectable()
export class ArenaProblemsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly generator: ArenaProblemGeneratorService,
    private readonly judge: JudgeService,
    private readonly contests: ArenaContestsService,
    private readonly learning: LearningService,
  ) {}

  // ===========================================================================
  // ADMIN
  // ===========================================================================

  async listForAdmin(status?: string) {
    const where: Prisma.ArenaProblemWhereInput = {};
    if (status === 'DRAFT' || status === 'PUBLISHED') {
      where.status = status;
    }

    const problems = await this.prisma.arenaProblem.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { difficultyIndex: 'asc' }],
      select: {
        ...PROBLEM_SUMMARY_SELECT,
        sourceDescription: true,
        referenceSolution: true,
        validationStatus: true,
        validationError: true,
        _count: { select: { attempts: true, testCases: true } },
      },
    });

    const problemIds = problems.map((p) => p.id);
    const [solvedCounts, manualCounts] = problemIds.length
      ? await Promise.all([
          this.prisma.arenaProblemAttempt.groupBy({
            by: ['problemId'],
            where: { solved: true, problemId: { in: problemIds } },
            _count: { _all: true },
          }),
          this.prisma.arenaTestCase.groupBy
            ? this.prisma.arenaTestCase.groupBy({
                by: ['problemId'],
                where: { kind: 'manual', problemId: { in: problemIds } },
                _count: { _all: true },
              })
            : Promise.resolve([]),
        ])
      : [[], []];
    const solvedByProblem = new Map(solvedCounts.map((s) => [s.problemId, s._count._all]));
    const manualByProblem = new Map(manualCounts.map((m) => [m.problemId, m._count._all]));

    return problems.map(({ _count, imageMimeType, referenceSolution, ...problem }) => {
      const hiddenTestCount = _count.testCases ?? 0;
      const legacyManual =
        hiddenTestCount > 0 && problem.validationStatus !== 'validated' && !referenceSolution;
      const manualTestCount = legacyManual
        ? hiddenTestCount
        : (manualByProblem.get(problem.id) ?? 0);
      return {
        ...problem,
        hasImage: Boolean(imageMimeType),
        attemptCount: _count.attempts,
        solvedCount: solvedByProblem.get(problem.id) ?? 0,
        hiddenTestCount,
        manualTestCount,
        hiddenTestStatus: this.hiddenTestStatusOf(problem.validationStatus, hiddenTestCount),
      };
    });
  }

  async getForAdmin(id: string) {
    const problem = await this.findProblemOrThrow(id);
    const [attemptCount, solvedCount, hintCount, tests] = await Promise.all([
      this.prisma.arenaProblemAttempt.count({ where: { problemId: id } }),
      this.prisma.arenaProblemAttempt.count({ where: { problemId: id, solved: true } }),
      this.prisma.arenaProblemAttempt.count({ where: { problemId: id, hintUsed: true } }),
      this.prisma.arenaTestCase.findMany({
        where: { problemId: id },
        orderBy: { order: 'asc' },
        select: { id: true, order: true, kind: true, input: true, expectedOutput: true },
      }),
    ]);
    const preview = (text: string) => (text.length > 160 ? `${text.slice(0, 160)}… (${text.length} chars)` : text);
    const manualTestCount = tests.filter((t) => this.isManualTestRow(t, problem)).length;
    return {
      ...this.toAdminView(problem, { attemptCount, solvedCount, hintCount }),
      hiddenTestCount: tests.length,
      manualTestCount,
      hiddenTestStatus: this.hiddenTestStatusOf(problem.validationStatus, tests.length),
      // Admin only: hidden tests are never part of any student response.
      hiddenTests: tests.map((t) => ({
        id: t.id,
        number: t.order + 1,
        kind: t.kind,
        isManual: this.isManualTestRow(t, problem),
        input: preview(t.input),
        expectedOutput: preview(t.expectedOutput),
      })),
    };
  }

  /**
   * Runs the generator (always 6 connected problems, one per XP tier) and
   * stores them as a new contest, as DRAFTs for preview.
   *
   * The previous contest leaves the arena: if students could have seen it, it
   * is ARCHIVED with its standings and medals (history); a never-published
   * draft set is simply deleted. Generation happens before any DB write and
   * everything else runs in one transaction: if generation fails nothing
   * changes, and a half-written set can never exist.
   */
  async generate(adminId: string, dto: GenerateArenaContestDto) {
    // Generating archives the current contest, so never do it mid-contest.
    const current = await this.contests.findCurrentContest();
    if (current && this.contests.stageOf(current) === 'live') {
      throw new ConflictException(
        'A contest is live right now. Generate the next one after it closes, so the live contest is not archived mid-way.',
      );
    }

    const description = dto.description.trim();
    const generated = await this.generator.generateContest(description);

    const batchId = randomUUID();
    const { created, archived } = await this.prisma.$transaction(async (tx) => {
      const archived = await this.contests.retireCurrentContests(tx);
      // Scheduled straight away for the next weekly slot (Sunday 17:00-20:00);
      // registration opens one week before it.
      await tx.arenaContest.create({
        data: {
          id: batchId,
          title: 'Sunday Arena',
          story: description,
          createdById: adminId,
          ...nextContestWindow(),
        },
      });
      const rows: ArenaProblem[] = [];
      for (const problem of generated) {
        rows.push(
          await tx.arenaProblem.create({
            data: {
              ...this.toProblemData(problem),
              status: ArenaProblemStatus.DRAFT,
              sourceDescription: description,
              generationMode: 'contest',
              batchId,
              createdById: adminId,
            },
          }),
        );
      }
      await tx.adminAuditLog.create({
        data: {
          adminId,
          action: 'ARENA_CONTEST_GENERATED',
          metadata: { batchId, problemIds: rows.map((r) => r.id), archivedContests: archived },
        },
      });
      return { created: rows, archived };
    });

    // Archived contests get their medals now.
    if (archived.length > 0) await this.contests.finalizeDueContests();

    return { batchId, problems: created.map((p) => this.toAdminView(p)) };
  }

  /**
   * Regenerates a whole 6-problem set in place: each tier's row keeps its id
   * and receives the new content, so no stale copy or image is left behind.
   * Refused once any student attempted a problem of the set, because their
   * hint/XP records refer to the current content.
   */
  async regenerateBatch(adminId: string, batchId: string, dto: RegenerateArenaContestDto) {
    const existing = await this.findBatchOrThrow(batchId);
    const contest = await this.contests.findContestOrThrow(batchId);
    if (contest.status !== 'CURRENT') {
      throw new ConflictException('Archived contests cannot be regenerated.');
    }
    // Regenerating turns the set back into drafts, so never while the contest is running
    // (checked before the generator is called, so nothing is spent on a refused request).
    if (this.contests.stageOf(contest) === 'live') {
      throw new ConflictException(
        'This contest is live right now. Regenerate it after it closes, so students keep their problems.',
      );
    }
    await this.assertBatchHasNoAttempts(batchId);

    const description = dto.description?.trim() || contest.story || existing[0].sourceDescription;
    const generated = await this.generator.generateContest(description);

    const updated = await this.prisma.$transaction(async (tx) => {
      // Generation takes minutes: the contest may have started in the meantime.
      if (this.contests.stageOf(contest) === 'live') {
        throw new ConflictException(
          'The contest started while the set was regenerating. Nothing was changed.',
        );
      }
      // Re-check inside the transaction in case a student started meanwhile.
      const attempts = await tx.arenaProblemAttempt.count({ where: { problem: { batchId } } });
      if (attempts > 0) {
        throw new ConflictException(
          'Students started this set while it was regenerating. Generate a new set instead.',
        );
      }
      const rowByTier = new Map(existing.map((p) => [p.difficultyIndex, p]));
      const rows: ArenaProblem[] = [];
      for (const problem of generated) {
        const data = {
          ...this.toProblemData(problem),
          status: ArenaProblemStatus.DRAFT,
          publishedAt: null,
          sourceDescription: description,
          generationMode: 'contest',
          batchId,
        };
        const current = rowByTier.get(problem.difficultyIndex);
        if (current) await tx.arenaTestCase.deleteMany({where: {problemId: current.id}});
        rows.push(
          current
            ? await tx.arenaProblem.update({ where: { id: current.id }, data })
            : await tx.arenaProblem.create({ data: { ...data, createdById: adminId } }),
        );
      }
      // Rows of the old set that no longer match a tier (e.g. duplicates) are removed.
      const keep = new Set(rows.map((r) => r.id));
      await tx.arenaProblem.deleteMany({
        where: { batchId, id: { notIn: [...keep] } },
      });
      await tx.arenaContest.update({ where: { id: batchId }, data: { story: description } });
      await tx.adminAuditLog.create({
        data: { adminId, action: 'ARENA_CONTEST_REGENERATED', metadata: { batchId } },
      });
      return rows;
    });

    return { batchId, problems: updated.map((p) => this.toAdminView(p)) };
  }

  async update(id: string, dto: UpdateArenaProblemDto) {
    const problem = await this.findProblemOrThrow(id);
    const data: Prisma.ArenaProblemUpdateInput = {};

    const textFields = [
      'title',
      'arabicTitle',
      'difficulty',
      'statement',
      'inputSpec',
      'outputSpec',
      'note',
      'hint',
      'timeLimit',
      'memoryLimit',
    ] as const;
    for (const field of textFields) {
      if (dto[field] !== undefined) {
        const value = dto[field]!.trim();
        (data as Record<string, unknown>)[field] = value || null;
      }
    }
    for (const required of ['title', 'difficulty', 'statement', 'inputSpec', 'outputSpec', 'hint'] as const) {
      if (dto[required] !== undefined && !dto[required]!.trim()) {
        throw new BadRequestException(`${required} cannot be empty.`);
      }
    }
    if (dto.constraints !== undefined) {
      data.constraints = dto.constraints.map((c) => c.trim()).filter(Boolean);
    }
    if (dto.examples !== undefined) {
      data.examples = dto.examples.map((ex) => ({
        input: ex.input,
        output: ex.output,
        explanation: ex.explanation?.trim() || '',
      })) as unknown as Prisma.InputJsonValue;
    }
    if (dto.xp !== undefined) {
      data.xp = dto.xp;
    }

    // Keep the plain-text rendering in sync with the edited fields.
    const merged = { ...problem, ...data } as ArenaProblem;
    data.formattedProblem = this.buildProblemText(merged, true);

    const updated = await this.prisma.arenaProblem.update({ where: { id }, data });
    return this.toAdminView(updated);
  }

  async setXp(id: string, xp: number) {
    await this.findProblemOrThrow(id);
    const updated = await this.prisma.arenaProblem.update({ where: { id }, data: { xp } });
    return this.toAdminView(updated);
  }

  async addHiddenTest(adminId: string, id: string, body: {input?: unknown; expectedOutput?: unknown}) {
    const problem = await this.findProblemOrThrow(id);
    if (problem.status !== ArenaProblemStatus.DRAFT) throw new ConflictException('Unpublish the problem before modifying tests.');
    if (await this.prisma.arenaProblemAttempt.count({where:{problemId:id}})) throw new ConflictException('Students already attempted this problem; its hidden tests are locked.');
    if (typeof body.input !== 'string' || typeof body.expectedOutput !== 'string' || body.input.length > 100000 || body.expectedOutput.length > 100000) throw new BadRequestException('Provide valid input and expected output (max 100,000 characters each).');
    const input = body.input, expectedOutput = body.expectedOutput;
    await this.prisma.$transaction(async tx => {
      const existing = await tx.arenaTestCase.findMany({where: {problemId: id}});
      if (existing.length >= 30) throw new BadRequestException('Maximum 30 hidden tests per problem.');
      if (existing.some(test => test.input.trim() === input.trim()) || (Array.isArray(problem.examples) && problem.examples.some((example: any) => String(example.input).trim() === input.trim()))) throw new BadRequestException('Choose a distinct input that is not a public example.');
      await tx.arenaTestCase.create({data: {problemId:id, order: Math.max(-1, ...existing.map(test => test.order)) + 1, kind:'manual', input, expectedOutput}});
      await tx.adminAuditLog.create({data: {adminId, action:'ARENA_HIDDEN_TEST_ADDED', metadata:{problemId:id}}});
    });
    return this.getForAdmin(id);
  }

  /**
   * Generates hidden test inputs with ai/generate_arena_inputs.py (stdlib only,
   * zero AI/Gemini calls), then validates the admin's reference and optional
   * brute-force Python solutions exclusively inside Judge0 via
   * JudgeService.executeBatch. Does NOT overwrite existing ArenaTestCase rows.
   */
  async generateAndValidateHiddenTests(
    adminId: string,
    id: string,
    dto: GenerateHiddenTestsDto,
  ) {
    const problem = await this.assertEditableHiddenTests(id);
    const referenceSolution = dto.referenceSolution;
    const bruteForceSolution = dto.bruteForceSolution?.trim() ? dto.bruteForceSolution : null;
    if (!referenceSolution.trim()) {
      throw new BadRequestException('Reference Python solution is required.');
    }

    const genResult = await this.runArenaInputGenerator({
      generatorType: dto.generatorType,
      params: dto.params ?? {},
      count: dto.count ?? 10,
      examples: this.examplesOf(problem).map((ex) => ({ input: ex.input, output: ex.output })),
      customInputs: dto.customInputs ?? [],
      seed: dto.seed,
    });

    if (!genResult.ok) {
      throw new BadRequestException(genResult.error || 'Could not generate inputs.');
    }

    const validation = await this.validateHiddenTestsWithJudge(
      problem,
      referenceSolution,
      bruteForceSolution,
      genResult.inputs,
    );

    if (validation.status === 'failed') {
      await this.prisma.arenaProblem.update({
        where: { id },
        data: {
          validationStatus: 'failed',
          validationError: validation.error,
        },
      });
      await this.prisma.adminAuditLog.create({
        data: {
          adminId,
          action: 'ARENA_HIDDEN_TESTS_VALIDATION_FAILED',
          metadata: { problemId: id, stage: validation.stage, generatorType: dto.generatorType },
        },
      });
    }

    return {
      ...validation,
      warnings: genResult.warnings ?? [],
    };
  }

  /**
   * Persists admin-approved hidden tests inside a single transaction after
   * re-running validation and computing expectedOutput server-side via Judge0.
   * Never trusts expected outputs sent from the browser.
   */
  async saveGeneratedHiddenTests(
    adminId: string,
    id: string,
    dto: SaveGeneratedHiddenTestsDto,
  ) {
    const problem = await this.assertEditableHiddenTests(id);
    const referenceSolution = dto.referenceSolution;
    const bruteForceSolution = dto.bruteForceSolution?.trim() ? dto.bruteForceSolution : null;
    if (!referenceSolution.trim()) {
      throw new BadRequestException('Reference Python solution is required.');
    }

    const mode = dto.mode ?? 'replace';
    const keepManual = dto.keepManual ?? true;
    const existing = await this.prisma.arenaTestCase.findMany({
      where: { problemId: id },
      orderBy: { order: 'asc' },
    });
    const keptExisting =
      mode === 'append'
        ? existing
        : keepManual
          ? existing.filter((t) => this.isManualTestRow(t, problem))
          : [];

    const exampleKeys = new Set(
      this.examplesOf(problem).map((ex) => this.judge.normalizeOutput(ex.input)),
    );
    const keptKeys = new Set(keptExisting.map((t) => this.judge.normalizeOutput(t.input)));
    const seenNew = new Set<string>();
    const normalizedInputs: GeneratedInputSpec[] = [];

    for (let i = 0; i < dto.inputs.length; i++) {
      const item = dto.inputs[i];
      if (typeof item.input !== 'string' || item.input.length > ARENA_MAX_IO_CHARS) {
        throw new BadRequestException(`Hidden test #${i + 1} exceeds ${ARENA_MAX_IO_CHARS} characters.`);
      }
      const key = this.judge.normalizeOutput(item.input);
      if (!key) {
        throw new BadRequestException(`Hidden test #${i + 1} cannot be empty.`);
      }
      if (exampleKeys.has(key)) {
        throw new BadRequestException(`Hidden test #${i + 1} duplicates a public example.`);
      }
      if (seenNew.has(key)) {
        throw new BadRequestException(`Hidden test #${i + 1} is duplicated in the selection.`);
      }
      if (keptKeys.has(key)) {
        throw new BadRequestException(
          `Hidden test #${i + 1} duplicates an existing test that is being kept. Switch to Replace or remove duplicates.`,
        );
      }
      seenNew.add(key);
      normalizedInputs.push({
        input: item.input,
        kind: item.kind,
        check_brute: Boolean(item.checkBrute),
      });
    }

    if (normalizedInputs.length === 0) {
      throw new BadRequestException('Select at least one hidden test to save.');
    }
    if (keptExisting.length + normalizedInputs.length > ARENA_MAX_HIDDEN_TESTS) {
      throw new BadRequestException(
        `Saving ${normalizedInputs.length} test(s) alongside ${keptExisting.length} kept test(s) exceeds the maximum of ${ARENA_MAX_HIDDEN_TESTS} hidden tests per problem.`,
      );
    }

    // Server-side authoritative validation & expectedOutput computation.
    const validation = await this.validateHiddenTestsWithJudge(
      problem,
      referenceSolution,
      bruteForceSolution,
      normalizedInputs,
    );
    if (validation.status === 'failed') {
      await this.prisma.arenaProblem.update({
        where: { id },
        data: {
          validationStatus: 'failed',
          validationError: validation.error,
        },
      });
      throw new BadRequestException(validation.error);
    }

    await this.prisma.$transaction(async (tx) => {
      const current = await tx.arenaProblem.findUnique({ where: { id } });
      if (!current) throw new NotFoundException('Arena problem not found.');
      if (current.status !== ArenaProblemStatus.DRAFT) {
        throw new ConflictException('Unpublish the problem before modifying tests.');
      }
      if (await tx.arenaProblemAttempt.count({ where: { problemId: id } })) {
        throw new ConflictException('Students already attempted this problem; its hidden tests are locked.');
      }

      if (mode === 'replace') {
        if (keepManual) {
          const deleteIds = existing
            .filter((t) => !this.isManualTestRow(t, current))
            .map((t) => t.id);
          if (deleteIds.length > 0) {
            await tx.arenaTestCase.deleteMany({
              where: { problemId: id, id: { in: deleteIds } },
            });
          }
        } else {
          await tx.arenaTestCase.deleteMany({ where: { problemId: id } });
        }
      }

      const surviving = await tx.arenaTestCase.findMany({
        where: { problemId: id },
        select: { order: true },
      });
      let nextOrder = Math.max(-1, ...surviving.map((t) => t.order)) + 1;

      for (const test of validation.tests) {
        await tx.arenaTestCase.create({
          data: {
            problemId: id,
            order: nextOrder++,
            kind: test.kind,
            input: test.input,
            expectedOutput: test.expectedOutput,
          },
        });
      }

      await tx.arenaProblem.update({
        where: { id },
        data: {
          referenceSolution,
          bruteForceSolution,
          validationStatus: 'validated',
          validationError: null,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminId,
          action: 'ARENA_HIDDEN_TESTS_GENERATED_SAVED',
          metadata: {
            problemId: id,
            mode,
            keepManual,
            savedCount: validation.tests.length,
            keptCount: surviving.length,
            totalCount: surviving.length + validation.tests.length,
          },
        },
      });
    });

    return this.getForAdmin(id);
  }

  async removeHiddenTest(adminId: string, id: string, testId: string) {
    const problem = await this.findProblemOrThrow(id);
    if (problem.status !== ArenaProblemStatus.DRAFT) throw new ConflictException('Unpublish the problem before modifying tests.');
    if (await this.prisma.arenaProblemAttempt.count({where:{problemId:id}})) throw new ConflictException('Students already attempted this problem; its hidden tests are locked.');
    await this.prisma.$transaction(async tx => {
      const deleted = await tx.arenaTestCase.deleteMany({where:{id:testId, problemId:id}});
      if (!deleted.count) throw new NotFoundException('Hidden test not found.');
      await tx.adminAuditLog.create({data: {adminId, action:'ARENA_HIDDEN_TEST_REMOVED', metadata:{problemId:id,testId}}});
    });
    return this.getForAdmin(id);
  }

  async setStatus(adminId: string, id: string, status: ArenaProblemStatus) {
    await this.findProblemOrThrow(id);
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.arenaProblem.update({
        where: { id },
        data: {
          status,
          publishedAt: status === ArenaProblemStatus.PUBLISHED ? new Date() : null,
        },
      });
      await tx.adminAuditLog.create({
        data: {
          adminId,
          action:
            status === ArenaProblemStatus.PUBLISHED
              ? 'ARENA_PROBLEM_PUBLISHED'
              : 'ARENA_PROBLEM_UNPUBLISHED',
          metadata: { problemId: id },
        },
      });
      return row;
    });
    return this.toAdminView(updated);
  }

  /**
   * Deletes the problem and (via cascade) its attempt rows. XP students
   * already earned stays on their account.
   */
  async remove(adminId: string, id: string) {
    const problem = await this.findProblemOrThrow(id);
    await this.prisma.$transaction([
      this.prisma.arenaProblem.delete({ where: { id } }),
      this.prisma.adminAuditLog.create({
        data: {
          adminId,
          action: 'ARENA_PROBLEM_DELETED',
          metadata: { problemId: id, title: problem.title },
        },
      }),
    ]);
    return { success: true, id };
  }

  // ===========================================================================
  // STUDENT
  // ===========================================================================

  /**
   * Published problems of a contest (the current one by default). Empty until
   * the contest's live window opens, so nobody can read the problems early.
   */
  /** `preview`: an admin trying the contest — problems are shown whatever the contest window. */
  async listPublished(userId: string, contestId?: string, preview = false) {
    const contest = contestId
      ? await this.contests.findContestOrThrow(contestId)
      : await this.contests.findCurrentContest();
    if (!contest || (!preview && !canViewProblems(this.contests.stageOf(contest)))) return [];

    const problems = await this.prisma.arenaProblem.findMany({
      where: { batchId: contest.id, status: ArenaProblemStatus.PUBLISHED },
      orderBy: [{ difficultyIndex: 'asc' }, { publishedAt: 'desc' }],
      select: PROBLEM_SUMMARY_SELECT,
    });
    const attempts = await this.prisma.arenaProblemAttempt.findMany({
      where: { userId, problemId: { in: problems.map((p) => p.id) } },
    });
    const attemptByProblem = new Map(attempts.map((a) => [a.problemId, a]));

    return problems.map(({ imageMimeType, status, ...problem }) => ({
      ...problem,
      contestId: contest.id,
      story: contest.story,
      hasImage: Boolean(imageMimeType),
      progress: this.toProgress(problem.xp, attemptByProblem.get(problem.id) ?? null),
    }));
  }

  async getPublished(userId: string, id: string, preview = false) {
    const { problem, contest, stage } = await this.findVisibleOrThrow(id, preview);
    if (preview) {
      return {
        ...this.toStudentView(problem, null),
        competition: { contestId: contest.id, stage, registered: false, canSubmit: true, preview: true },
      };
    }
    const [attempt, registered] = await Promise.all([
      this.prisma.arenaProblemAttempt.findUnique({
        where: { userId_problemId: { userId, problemId: id } },
      }),
      this.isRegistered(contest.id, userId),
    ]);
    return {
      ...this.toStudentView(problem, attempt),
      competition: {
        contestId: contest.id,
        stage,
        registered,
        canSubmit: canCompete(stage) && registered,
      },
    };
  }

  /**
   * Reveals the hint. The 25% penalty is recorded at most once per student
   * per problem: the conditional update only matches while hintUsed=false and
   * solved=false, so repeated or concurrent calls cannot apply it twice, and a
   * student who already solved the problem sees the hint without penalty.
   */
  async useHint(userId: string, id: string, preview = false) {
    const { problem, contest, stage } = await this.findVisibleOrThrow(id, preview);

    // Admin preview: the hint is shown and nothing is recorded.
    if (preview) {
      return {
        hint: problem.hint,
        penaltyApplied: false,
        practice: true,
        preview: true,
        progress: this.toProgress(problem.xp, null),
      };
    }

    // Outside the live window no XP can be earned, so the hint is free practice
    // material and nothing is recorded.
    if (!canCompete(stage)) {
      const existing = await this.prisma.arenaProblemAttempt.findUnique({
        where: { userId_problemId: { userId, problemId: id } },
      });
      return {
        hint: problem.hint,
        penaltyApplied: false,
        practice: true,
        progress: this.toProgress(problem.xp, existing),
      };
    }
    await this.assertRegistered(contest.id, userId);
    const attempt = await this.ensureAttempt(userId, id);

    const { count } = await this.prisma.arenaProblemAttempt.updateMany({
      where: { id: attempt.id, hintUsed: false, solved: false },
      data: { hintUsed: true, hintUsedAt: new Date() },
    });
    const current = await this.prisma.arenaProblemAttempt.findUniqueOrThrow({
      where: { id: attempt.id },
    });

    return {
      hint: problem.hint,
      penaltyApplied: count === 1,
      practice: false,
      progress: this.toProgress(problem.xp, current),
    };
  }

  /** Runs the code against the problem's visible examples only. Never awards XP. */
  async runExamples(id: string, dto: ArenaSolutionDto, preview = false) {
    const { problem } = await this.findVisibleOrThrow(id, preview);
    const { hiddenTests, ...run } = await this.executeSuite(problem, dto, []);
    return run;
  }

  /**
   * Judges a submission by running it on the real executor against the
   * visible examples AND every hidden test; the verdict comes from comparing
   * outputs only. Hidden test inputs/outputs are never returned. XP is
   * computed here from the stored hint flag; nothing XP-related is read from
   * the request.
   *
   * Problems without hidden tests (older generated ones) fall back to the
   * previous behaviour: examples + AI review.
   */
  async submit(userId: string, id: string, dto: ArenaSolutionDto, preview = false) {
    const { problem, contest, stage } = await this.findVisibleOrThrow(id, preview);
    if (preview) return this.previewSubmit(problem, dto);
    if (!canCompete(stage)) {
      throw new ForbiddenException(
        'Submissions are closed: this contest is not live right now. You can still run your code on the examples.',
      );
    }
    await this.assertRegistered(contest.id, userId);
    const attempt = await this.ensureAttempt(userId, id);
    const language = dto.language || 'cpp';

    const hiddenTests = await this.prisma.arenaTestCase.findMany({
      where: { problemId: problem.id },
      orderBy: { order: 'asc' },
      select: { input: true, expectedOutput: true },
    });
    const run = await this.executeSuite(problem, dto, hiddenTests);
    let verdict: ArenaVerdict = run.verdict;
    let feedbackEn = run.feedbackEn;
    let feedbackAr = run.feedbackAr;
    let failedScenario: string | null = run.failedScenario;

    // With hidden tests the executor's verdict is final (AI only writes bilingual
    // feedback). Without hidden tests, AI reviews accepted code for edge cases.
    let aiReviewed = false;
    if (verdict === 'Accepted' && hiddenTests.length === 0) {
      const ai = await this.judge.evaluateAiSubmission({
        problemText: this.buildProblemText(problem, false),
        studentCode: dto.code,
      });
      if (ai.judge_error) {
        if (process.env.ARENA_REQUIRE_AI_JUDGE === 'true') {
          throw new ServiceUnavailableException(
            'Your code passed all examples, but the AI judge is unavailable right now. The submission was not counted — please try again shortly.',
          );
        }
        feedbackEn = 'All examples passed on the real judge. (AI feedback is unavailable right now.)';
        feedbackAr = 'اجتاز الكود جميع الأمثلة على المحكم الفعلي. (ملاحظات الذكاء الاصطناعي غير متاحة حالياً.)';
      } else {
        aiReviewed = true;
        verdict = ai.verdict === 'Accepted' ? 'Accepted' : this.normalizeVerdict(ai.verdict);
        if (ai.feedback_en?.trim()) feedbackEn = ai.feedback_en.trim();
        if (ai.feedback_ar?.trim()) feedbackAr = ai.feedback_ar.trim();
        failedScenario = ai.verdict === 'Accepted' ? null : ai.failed_scenario || null;
      }
    } else {
      try {
        const failedPublic = run.exampleResults.find((ex) => !ex.passed);
        const publicDetail = failedPublic
          ? `\nFailed public example ${failedPublic.index + 1}: ` +
            (failedPublic.error
              ? `error=${String(failedPublic.error).slice(0, 1000)}`
              : `expected=${JSON.stringify(failedPublic.expectedOutput).slice(0, 300)}, actual=${JSON.stringify(failedPublic.actualOutput).slice(0, 300)}`)
          : '';
        const hiddenSummary = hiddenTests.length
          ? `\nHidden tests passed: ${run.hiddenTests.passed}/${run.hiddenTests.total}` +
            (run.hiddenTests.failedTest ? ` (failed on hidden test ${run.hiddenTests.failedTest})` : '')
          : '';
        const ai = await this.judge.evaluateAiSubmission({
          problemText:
            `${this.buildProblemText(problem, false)}\n\n` +
            `AUTHORITATIVE JUDGE VERDICT: ${verdict}\n` +
            `Language: ${language}\n` +
            `Examples passed: ${run.exampleResults.filter((ex) => ex.passed).length}/${run.exampleResults.length}` +
            `${hiddenSummary}${publicDetail}\n` +
            `Explain in both English (feedback_en) and Arabic (feedback_ar) how well the student's code matches the problem requirements and why it received this verdict. Do not override the verdict or invent hidden test inputs.`,
          studentCode: dto.code,
        });
        if (!ai.judge_error) {
          aiReviewed = true;
          if (ai.feedback_en?.trim()) feedbackEn = ai.feedback_en.trim();
          if (ai.feedback_ar?.trim()) feedbackAr = ai.feedback_ar.trim();
        }
      } catch {
        // Executor verdict and bilingual fallback feedback remain authoritative if AI is offline.
      }
    }
    const feedback = [feedbackEn, feedbackAr].filter(Boolean).join('\n');

    const accepted = verdict === 'Accepted';
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.arenaProblemAttempt.update({
        where: { id: attempt.id },
        data: {
          submissionCount: { increment: 1 },
          lastVerdict: verdict,
          lastLanguage: language,
        },
      });
      if (!accepted) {
        // Rejections only count against the leaderboard until the problem is solved.
        await tx.arenaProblemAttempt.updateMany({
          where: { id: attempt.id, solved: false },
          data: { failedCount: { increment: 1 } },
        });
      }

      let xpAwarded = 0;
      if (accepted) {
        // Only the first accepted submission flips solved=false -> true.
        const { count } = await tx.arenaProblemAttempt.updateMany({
          where: { id: attempt.id, solved: false },
          data: { solved: true, solvedAt: new Date() },
        });
        if (count === 1) {
          // hintUsed can no longer change: useHint requires solved=false and
          // waits on this row lock until we commit.
          const locked = await tx.arenaProblemAttempt.findUniqueOrThrow({
            where: { id: attempt.id },
          });
          xpAwarded = calculateEarnedXp(problem.xp, locked.hintUsed);
          await tx.arenaProblemAttempt.update({
            where: { id: attempt.id },
            data: { earnedXp: xpAwarded },
          });
          await tx.user.update({
            where: { id: userId },
            data: { totalXp: { increment: xpAwarded }, lastActiveAt: new Date() },
          });
        }
      }

      const current = await tx.arenaProblemAttempt.findUniqueOrThrow({
        where: { id: attempt.id },
      });
      return { xpAwarded, current };
    });

    if (result.xpAwarded > 0) {
      // Same bookkeeping as lessons/challenges: streak, DailyActivity and
      // achievements (xp-1000 ...). XP itself was already credited above.
      await this.learning
        .recordActivityAndStreak(userId, {
          isChallenge: true,
          xpEarned: result.xpAwarded,
          creditTotalXp: false,
        })
        .catch(() => undefined);
    }

    return {
      verdict,
      feedback,
      feedbackEn,
      feedbackAr,
      failedScenario,
      aiReviewed,
      exampleResults: run.exampleResults,
      hiddenTests: run.hiddenTests,
      xpAwarded: result.xpAwarded,
      alreadySolved: accepted && result.xpAwarded === 0,
      hint: result.current.solved ? problem.hint : null,
      progress: this.toProgress(problem.xp, result.current),
    };
  }

  /**
   * Admin preview of a submission: the same judging on the examples and hidden tests, but
   * nothing is recorded (no attempt, XP, standing or medal). The AI review that problems
   * without hidden tests get is skipped, so a preview never spends Gemini credits.
   */
  private async previewSubmit(problem: ArenaProblem, dto: ArenaSolutionDto) {
    const hiddenTests = await this.prisma.arenaTestCase.findMany({
      where: { problemId: problem.id },
      orderBy: { order: 'asc' },
      select: { input: true, expectedOutput: true },
    });
    const run = await this.executeSuite(problem, dto, hiddenTests);
    const accepted = run.verdict === 'Accepted';
    const feedbackEn =
      accepted && hiddenTests.length === 0
        ? 'All examples passed. (Admin preview: the AI edge-case review is skipped, so no Gemini credits are used.)'
        : run.feedbackEn;
    const feedbackAr =
      accepted && hiddenTests.length === 0
        ? 'اجتاز الكود جميع الأمثلة. (معاينة الأدمن: تم تخطي مراجعة الذكاء الاصطناعي.)'
        : run.feedbackAr;
    const feedback = [feedbackEn, feedbackAr].filter(Boolean).join('\n');
    const solvedPreview = accepted
      ? ({ hintUsed: false, hintUsedAt: null, solved: true, solvedAt: new Date(), earnedXp: 0, submissionCount: 1, lastVerdict: run.verdict } as ArenaProblemAttempt)
      : null;

    return {
      verdict: run.verdict,
      feedback,
      feedbackEn,
      feedbackAr,
      failedScenario: run.failedScenario,
      aiReviewed: false,
      exampleResults: run.exampleResults,
      hiddenTests: run.hiddenTests,
      xpAwarded: 0,
      alreadySolved: false,
      preview: true,
      hint: problem.hint,
      progress: this.toProgress(problem.xp, solvedPreview),
    };
  }

  async getMyXp(userId: string) {
    const attempts = await this.prisma.arenaProblemAttempt.findMany({
      where: { userId },
      include: { problem: { select: { id: true, title: true, xp: true, status: true } } },
      orderBy: { updatedAt: 'desc' },
    });
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { totalXp: true },
    });

    const solved = attempts.filter((a) => a.solved);
    return {
      arenaEarnedXp: solved.reduce((sum, a) => sum + a.earnedXp, 0),
      totalXp: user?.totalXp ?? 0,
      solvedCount: solved.length,
      hintsUsed: attempts.filter((a) => a.hintUsed).length,
      problems: attempts.map((a) => ({
        problemId: a.problemId,
        title: a.problem.title,
        problemXp: a.problem.xp,
        ...this.toProgress(a.problem.xp, a),
      })),
    };
  }

  // ===========================================================================
  // HELPERS
  // ===========================================================================

  private async findProblemOrThrow(id: string) {
    const problem = await this.prisma.arenaProblem.findUnique({ where: { id } });
    if (!problem) {
      throw new NotFoundException('Arena problem not found.');
    }
    return problem;
  }

  /** Students only ever see published problems; drafts look nonexistent. */
  /**
   * A published problem whose contest window has opened. Drafts look
   * nonexistent; problems of a contest that has not started are forbidden.
   */
  private async findVisibleOrThrow(id: string, preview = false) {
    const problem = await this.prisma.arenaProblem.findFirst({
      where: { id, status: ArenaProblemStatus.PUBLISHED },
      include: { contest: true },
    });
    if (!problem || !problem.contest) {
      throw new NotFoundException('Arena problem not found.');
    }
    const { contest, ...rest } = problem;
    const stage = this.contests.stageOf(contest);
    if (!preview && !canViewProblems(stage)) {
      throw new ForbiddenException("This contest hasn't started yet.");
    }
    return { problem: rest as ArenaProblem, contest, stage };
  }

  private async isRegistered(contestId: string, userId: string) {
    const registration = await this.prisma.arenaRegistration.findUnique({
      where: { contestId_userId: { contestId, userId } },
    });
    return Boolean(registration);
  }

  private async assertRegistered(contestId: string, userId: string) {
    if (!(await this.isRegistered(contestId, userId))) {
      throw new ForbiddenException('Register for this contest first.');
    }
  }

  private async findBatchOrThrow(batchId: string) {
    const problems = await this.prisma.arenaProblem.findMany({
      where: { batchId },
      orderBy: { difficultyIndex: 'asc' },
    });
    if (problems.length === 0) {
      throw new NotFoundException('Arena problem set not found.');
    }
    return problems;
  }

  private async assertBatchHasNoAttempts(batchId: string) {
    const attempts = await this.prisma.arenaProblemAttempt.count({
      where: { problem: { batchId } },
    });
    if (attempts > 0) {
      throw new ConflictException(
        `This set cannot be regenerated: students already made ${attempts} attempt(s) on it. Generate a new set instead.`,
      );
    }
  }

  private async ensureAttempt(userId: string, problemId: string): Promise<ArenaProblemAttempt> {
    const existing = await this.prisma.arenaProblemAttempt.findUnique({
      where: { userId_problemId: { userId, problemId } },
    });
    if (existing) return existing;
    try {
      return await this.prisma.arenaProblemAttempt.create({ data: { userId, problemId } });
    } catch (err) {
      // A concurrent request created it first.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return this.prisma.arenaProblemAttempt.findUniqueOrThrow({
          where: { userId_problemId: { userId, problemId } },
        });
      }
      throw err;
    }
  }

  private toProblemData(problem: GeneratedArenaProblem) {
    return {
      ...problem,
      constraints: problem.constraints as Prisma.InputJsonValue,
      examples: problem.examples as unknown as Prisma.InputJsonValue,
      starterCode: problem.starterCode as Prisma.InputJsonValue,
      rawOutput: problem.rawOutput as Prisma.InputJsonValue,
    };
  }

  private examplesOf(problem: ArenaProblem): ArenaExample[] {
    return Array.isArray(problem.examples) ? (problem.examples as unknown as ArenaExample[]) : [];
  }

  private constraintsOf(problem: ArenaProblem): string[] {
    return Array.isArray(problem.constraints) ? (problem.constraints as string[]) : [];
  }

  private imageUrlOf(problem: ArenaProblem): string | null {
    if (!problem.imageData || !problem.imageMimeType) return null;
    return `data:${problem.imageMimeType};base64,${Buffer.from(problem.imageData).toString('base64')}`;
  }

  /** Plain-text problem used for the AI judge (without the hint) and as formattedProblem. */
  private buildProblemText(problem: ArenaProblem, includeHint: boolean): string {
    const constraints = this.constraintsOf(problem);
    const examples = this.examplesOf(problem)
      .map((ex, i) => `Example ${i + 1}\nInput:\n${ex.input}\n\nOutput:\n${ex.output}`)
      .join('\n\n');
    const sections = [
      problem.title,
      `time limit per test: ${problem.timeLimit || 'N/A'}`,
      `memory limit per test: ${problem.memoryLimit || 'N/A'}`,
      '',
      problem.statement,
      '',
      `Input\n${problem.inputSpec}`,
      '',
      `Output\n${problem.outputSpec}`,
      '',
      `Constraints\n${constraints.map((c) => `- ${c}`).join('\n') || 'N/A'}`,
      '',
      `Examples\n${examples}`,
      '',
      `Note:\n${problem.note || 'N/A'}`,
    ];
    if (includeHint) {
      sections.push('', `Hint (50% Solution):\n${problem.hint}`);
    }
    return sections.join('\n').trim();
  }

  /**
   * Executes the code on the real judge against the visible examples and the
   * hidden tests in ONE batch (JudgeService.executeBatch — Judge0 batch API,
   * with a per-input fallback). The reported failure is the earliest failing
   * case in order (examples first). Example results are returned in full;
   * hidden tests only as counts + the failing test number.
   */
  private async executeSuite(
    problem: ArenaProblem,
    dto: ArenaSolutionDto,
    hiddenTests: Array<{ input: string; expectedOutput: string }>,
  ) {
    const language = dto.language || 'cpp';
    const timeLimit = Math.min(Math.max(parseFloat(problem.timeLimit || '') || 2, 1), 5);
    const memoryLimit = Math.min(Math.max(parseInt(problem.memoryLimit || '', 10) || 128, 64), 256);

    const examples = this.examplesOf(problem);
    const cases = [
      ...examples.map((ex, index) => ({ hidden: false, index, input: ex.input, expected: ex.output })),
      ...hiddenTests.map((t, index) => ({ hidden: true, index, input: t.input, expected: t.expectedOutput })),
    ];

    const executions = await this.judge.executeBatch(
      dto.code,
      language,
      cases.map((c) => c.input),
      timeLimit,
      memoryLimit,
    );
    const results = executions.map((res, i) => ({
      passed:
        res.status === 'SUCCESS' &&
        this.judge.normalizeOutput(res.stdout) === this.judge.normalizeOutput(cases[i].expected),
      status: res.status,
      stdout: res.stdout,
      executionTime: res.executionTime,
      error:
        res.status === 'COMPILATION_ERROR'
          ? res.compileError
          : res.status === 'SUCCESS'
            ? null
            : res.stderr || res.status,
    }));

    const exampleResults = examples.flatMap((ex, index) => {
      const r = results[index];
      return r
        ? [{
            index,
            input: ex.input,
            expectedOutput: ex.output,
            actualOutput: r.stdout,
            passed: r.passed,
            executionTime: r.executionTime,
            error: r.error,
          }]
        : [];
    });

    const failIdx = results.findIndex((r) => r && !r.passed);
    const hiddenPassed = results.filter((r, i) => r?.passed && cases[i].hidden).length;
    let verdict: ArenaVerdict = 'Accepted';
    let failedScenario: string | null = null;
    let feedbackEn = hiddenTests.length
      ? `Passed all ${examples.length} examples and ${hiddenTests.length} hidden tests.`
      : 'All examples passed.';
    let feedbackAr = hiddenTests.length
      ? `نجح الكود في جميع الأمثلة (${examples.length}) والاختبارات المخفية (${hiddenTests.length}).`
      : 'نجح الكود في جميع الأمثلة.';

    if (failIdx !== -1) {
      const c = cases[failIdx];
      const r = results[failIdx]!;
      verdict =
        r.status === 'COMPILATION_ERROR'
          ? 'Compilation Error'
          : r.status === 'RUNTIME_ERROR'
            ? 'Run Time Error'
            : r.status === 'TIME_LIMIT_EXCEEDED'
              ? 'Time Limit Exceeded'
              : 'Wrong Answer';
      const where = c.hidden ? `hidden test ${c.index + 1}` : `example ${c.index + 1}`;
      const whereAr = c.hidden ? `الاختبار المخفي ${c.index + 1}` : `المثال ${c.index + 1}`;
      failedScenario = c.hidden ? `Hidden test ${c.index + 1}` : `Example ${c.index + 1}`;
      feedbackEn =
        verdict === 'Compilation Error'
          ? 'Your code does not compile.'
          : c.hidden
            ? `Your code passed the examples but got ${verdict} on ${where}. Think about edge cases and the input limits.`
            : verdict === 'Wrong Answer'
              ? `Your output differs from the expected output on ${where}.`
              : `${verdict} on ${where}.`;
      feedbackAr =
        verdict === 'Compilation Error'
          ? 'الكود يحتوي على خطأ في الترجمة (Compilation Error).'
          : c.hidden
            ? `نجح الكود في الأمثلة لكنه حصل على ${verdict} في ${whereAr}. راجع الحالات الحدية وحدود المدخلات.`
            : verdict === 'Wrong Answer'
              ? `مخرج الكود يختلف عن المخرج المتوقع في ${whereAr}.`
              : `حدث ${verdict} في ${whereAr}.`;
    }

    return {
      verdict,
      feedback: [feedbackEn, feedbackAr].filter(Boolean).join('\n'),
      feedbackEn,
      feedbackAr,
      failedScenario,
      exampleResults,
      // Counts only: hidden inputs/outputs never leave the server.
      hiddenTests: {
        total: hiddenTests.length,
        passed: hiddenPassed,
        failedTest: failIdx !== -1 && cases[failIdx].hidden ? cases[failIdx].index + 1 : null,
      },
    };
  }

  private normalizeVerdict(verdict: string): ArenaVerdict {
    const known: ArenaVerdict[] = [
      'Accepted',
      'Wrong Answer',
      'Compilation Error',
      'Run Time Error',
      'Time Limit Exceeded',
      'Memory Limit Exceeded',
    ];
    return known.includes(verdict as ArenaVerdict) ? (verdict as ArenaVerdict) : 'Wrong Answer';
  }

  private toProgress(problemXp: number, attempt: ArenaProblemAttempt | null) {
    const hintUsed = attempt?.hintUsed ?? false;
    return {
      hintUsed,
      hintUsedAt: attempt?.hintUsedAt ?? null,
      solved: attempt?.solved ?? false,
      solvedAt: attempt?.solvedAt ?? null,
      earnedXp: attempt?.earnedXp ?? 0,
      maxEarnableXp: calculateEarnedXp(problemXp, hintUsed),
      submissionCount: attempt?.submissionCount ?? 0,
      lastVerdict: attempt?.lastVerdict ?? null,
      hintPenaltyRate: HINT_PENALTY_RATE,
    };
  }

  private hiddenTestStatusOf(
    validationStatus: string | null | undefined,
    hiddenTestCount: number,
  ): 'none' | 'failed' | 'validated' | 'manual' {
    if (validationStatus === 'failed') return 'failed';
    if (hiddenTestCount === 0) return 'none';
    if (validationStatus === 'validated') return 'validated';
    return 'manual';
  }

  private isManualTestRow(
    test: { kind: string },
    problem: { validationStatus?: string | null; referenceSolution?: string | null },
  ): boolean {
    if (test.kind === 'manual') return true;
    return !problem.referenceSolution && problem.validationStatus !== 'validated';
  }

  private async assertEditableHiddenTests(id: string) {
    const problem = await this.findProblemOrThrow(id);
    if (problem.status !== ArenaProblemStatus.DRAFT) {
      throw new ConflictException('Unpublish the problem before modifying tests.');
    }
    if (await this.prisma.arenaProblemAttempt.count({ where: { problemId: id } })) {
      throw new ConflictException('Students already attempted this problem; its hidden tests are locked.');
    }
    return problem;
  }

  private resolveInputGeneratorPath(): string {
    const candidates = [
      process.env.ARENA_INPUT_GENERATOR_PATH,
      path.resolve(process.cwd(), '..', 'ai', 'generate_arena_inputs.py'),
      path.resolve(process.cwd(), 'ai', 'generate_arena_inputs.py'),
    ].filter((p): p is string => Boolean(p));

    const found = candidates.find((p) => fs.existsSync(p));
    if (!found) {
      throw new ServiceUnavailableException(
        'Input generator script (ai/generate_arena_inputs.py) was not found.',
      );
    }
    return found;
  }

  /** Runs ONLY the trusted stdlib-only input generator script (-I isolated). */
  private runArenaInputGenerator(payload: Record<string, unknown>): Promise<{
    ok: boolean;
    error?: string;
    inputs: GeneratedInputSpec[];
    warnings?: string[];
  }> {
    const scriptPath = this.resolveInputGeneratorPath();

    return new Promise((resolve, reject) => {
      const child = spawn(process.env.PYTHON_BIN || 'python', ['-I', scriptPath], {
        env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      let stdout = '';
      let stderr = '';
      let settled = false;
      const done = (fn: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        fn();
      };

      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        done(() =>
          reject(new BadRequestException('Input generator timed out. Reduce input sizes and try again.')),
        );
      }, INPUT_GENERATOR_TIMEOUT_MS);

      child.stdout.on('data', (chunk: Buffer) => {
        if (stdout.length + chunk.length > INPUT_GENERATOR_MAX_STDOUT) {
          child.kill('SIGKILL');
          done(() =>
            reject(new BadRequestException('Generated inputs exceeded the maximum allowed size.')),
          );
          return;
        }
        stdout += chunk.toString('utf-8');
      });

      child.stderr.on('data', (chunk: Buffer) => {
        if (stderr.length < 4000) stderr += chunk.toString('utf-8');
      });

      child.on('error', (err) => {
        done(() =>
          reject(
            new ServiceUnavailableException(
              `Could not start Python input generator: ${err.message}`,
            ),
          ),
        );
      });

      child.on('close', () => {
        done(() => {
          const line = stdout
            .split(/\r?\n/)
            .reverse()
            .find((l) => l.startsWith(INPUT_GENERATOR_PREFIX));
          if (!line) {
            reject(
              new BadRequestException(
                stderr.trim() || 'Input generator did not return a valid result.',
              ),
            );
            return;
          }
          try {
            resolve(JSON.parse(line.slice(INPUT_GENERATOR_PREFIX.length)));
          } catch {
            reject(new BadRequestException('Failed to parse input generator output.'));
          }
        });
      });

      child.stdin.write(JSON.stringify(payload));
      child.stdin.end();
    });
  }

  private formatExecFailure(
    label: string,
    res: { status: string; compileError?: string | null; stderr?: string | null },
  ): string {
    if (res.status === 'COMPILATION_ERROR') {
      return `${label} failed with Syntax/Compilation Error: ${(res.compileError || '').slice(0, 400)}`;
    }
    if (res.status === 'TIME_LIMIT_EXCEEDED') {
      return `${label} exceeded the time limit (TLE).`;
    }
    return `${label} failed with Runtime Error: ${(res.stderr || res.status).slice(0, 400)}`;
  }

  private previewSnippet(text: string): string {
    const clean = text.replace(/\r\n/g, '\n');
    return clean.length > 180 ? `${clean.slice(0, 180)}…` : clean;
  }

  /**
   * Executes admin-supplied Python solutions exclusively inside Judge0 via
   * JudgeService.executeBatch following the exact 3-step validation logic in
   * ai/arena_tests.py (examples -> brute-force cross-check -> full hidden set).
   */
  private async validateHiddenTestsWithJudge(
    problem: ArenaProblem,
    referenceSolution: string,
    bruteForceSolution: string | null,
    inputs: GeneratedInputSpec[],
  ): Promise<{
    status: 'validated' | 'failed';
    stage: 'examples' | 'brute_force' | 'hidden' | 'done';
    error: string | null;
    tests: Array<{
      input: string;
      expectedOutput: string;
      kind: 'edge' | 'random' | 'large';
      checkBrute: boolean;
    }>;
    summary: ValidationSummary;
  }> {
    const examples = this.examplesOf(problem);
    const timeLimit = Math.min(Math.max(parseFloat(problem.timeLimit || '') || 2, 1), 5);
    const memoryLimit = Math.min(Math.max(parseInt(problem.memoryLimit || '', 10) || 128, 64), 256);

    const bruteIndices = bruteForceSolution
      ? inputs
          .map((item, idx) => (item.check_brute ? idx : -1))
          .filter((idx) => idx >= 0)
          .slice(0, ARENA_MAX_BRUTE_CHECKS)
      : [];
    const bruteIndexSet = new Set(bruteIndices);
    const plannedExecutions =
      examples.length +
      inputs.length +
      (bruteForceSolution ? examples.length + bruteIndices.length : 0);

    const summary: ValidationSummary = {
      total: inputs.length,
      edge: inputs.filter((t) => t.kind === 'edge').length,
      random: inputs.filter((t) => t.kind === 'random').length,
      large: inputs.filter((t) => t.kind === 'large').length,
      bruteChecked: bruteForceSolution ? examples.length + bruteIndices.length : 0,
    };

    const fail = (stage: 'examples' | 'brute_force' | 'hidden', error: string) => ({
      status: 'failed' as const,
      stage,
      error,
      tests: [],
      summary,
    });

    if (inputs.length === 0) {
      return fail('hidden', 'No hidden test inputs were provided.');
    }
    if (inputs.length > ARENA_MAX_HIDDEN_TESTS) {
      return fail('hidden', `Maximum ${ARENA_MAX_HIDDEN_TESTS} hidden tests per problem.`);
    }
    if (plannedExecutions > ARENA_MAX_EXECUTIONS) {
      return fail(
        'hidden',
        `Validation requires ${plannedExecutions} executions, exceeding the safe limit of ${ARENA_MAX_EXECUTIONS}. Reduce the test count.`,
      );
    }

    // 1. Reference solution must reproduce every visible example.
    if (examples.length > 0) {
      const exampleRuns = await this.judge.executeBatch(
        referenceSolution,
        'python',
        examples.map((ex) => ex.input),
        timeLimit,
        memoryLimit,
      );
      for (let i = 0; i < examples.length; i++) {
        const res = exampleRuns[i];
        if (!res || res.status !== 'SUCCESS') {
          return fail(
            'examples',
            res
              ? this.formatExecFailure(`Reference solution on example ${i + 1}`, res)
              : `Reference solution produced no result on example ${i + 1}.`,
          );
        }
        if ((res.stdout || '').length > ARENA_MAX_IO_CHARS) {
          return fail(
            'examples',
            `Reference solution output on example ${i + 1} exceeded ${ARENA_MAX_IO_CHARS} characters.`,
          );
        }
        const actual = this.judge.normalizeOutput(res.stdout);
        const expected = this.judge.normalizeOutput(examples[i].output);
        if (actual !== expected) {
          return fail(
            'examples',
            `Example ${i + 1} disagrees with the reference solution: expected ${JSON.stringify(expected)}, reference printed ${JSON.stringify(actual)}.`,
          );
        }
      }
    }

    const refOutputsByIndex = new Map<number, string>();

    // 2. Brute-force cross-check on visible examples and small hidden inputs.
    if (bruteForceSolution) {
      const smallHiddenStdins = bruteIndices.map((idx) => inputs[idx].input);
      const bruteStdins = [...examples.map((ex) => ex.input), ...smallHiddenStdins];

      const [refSmallRuns, bruteRuns] = await Promise.all([
        smallHiddenStdins.length > 0
          ? this.judge.executeBatch(
              referenceSolution,
              'python',
              smallHiddenStdins,
              timeLimit,
              memoryLimit,
            )
          : Promise.resolve([]),
        bruteStdins.length > 0
          ? this.judge.executeBatch(
              bruteForceSolution,
              'python',
              bruteStdins,
              timeLimit,
              memoryLimit,
            )
          : Promise.resolve([]),
      ]);

      // Check brute force on examples (reference already matched examples above).
      for (let i = 0; i < examples.length; i++) {
        const bRes = bruteRuns[i];
        if (!bRes || bRes.status !== 'SUCCESS') {
          return fail(
            'brute_force',
            bRes
              ? this.formatExecFailure(`Brute-force solution on example ${i + 1}`, bRes)
              : `Brute-force solution produced no result on example ${i + 1}.`,
          );
        }
        if ((bRes.stdout || '').length > ARENA_MAX_IO_CHARS) {
          return fail(
            'brute_force',
            `Brute-force output on example ${i + 1} exceeded ${ARENA_MAX_IO_CHARS} characters.`,
          );
        }
        const expected = this.judge.normalizeOutput(examples[i].output);
        const bruteOut = this.judge.normalizeOutput(bRes.stdout);
        if (bruteOut !== expected) {
          return fail(
            'brute_force',
            `Reference and brute-force disagree on example ${i + 1}: reference printed ${JSON.stringify(expected)} vs brute-force printed ${JSON.stringify(bruteOut)}.`,
          );
        }
      }

      // Check reference vs brute force on small generated/custom inputs.
      for (let k = 0; k < bruteIndices.length; k++) {
        const idx = bruteIndices[k];
        const rRes = refSmallRuns[k];
        const bRes = bruteRuns[examples.length + k];
        if (!rRes || rRes.status !== 'SUCCESS') {
          return fail(
            'brute_force',
            rRes
              ? this.formatExecFailure(`Reference solution on cross-check input #${k + 1}`, rRes)
              : `Reference solution produced no result on cross-check input #${k + 1}.`,
          );
        }
        if (!bRes || bRes.status !== 'SUCCESS') {
          return fail(
            'brute_force',
            bRes
              ? this.formatExecFailure(`Brute-force solution on cross-check input #${k + 1}`, bRes)
              : `Brute-force solution produced no result on cross-check input #${k + 1}.`,
          );
        }
        if ((rRes.stdout || '').length > ARENA_MAX_IO_CHARS || (bRes.stdout || '').length > ARENA_MAX_IO_CHARS) {
          return fail(
            'brute_force',
            `Output on cross-check input #${k + 1} exceeded ${ARENA_MAX_IO_CHARS} characters.`,
          );
        }
        const refOut = this.judge.normalizeOutput(rRes.stdout);
        const bruteOut = this.judge.normalizeOutput(bRes.stdout);
        if (refOut !== bruteOut) {
          return fail(
            'brute_force',
            `Reference and brute-force disagree on ${JSON.stringify(this.previewSnippet(inputs[idx].input))}: reference=${JSON.stringify(refOut)} vs brute-force=${JSON.stringify(bruteOut)}.`,
          );
        }
        refOutputsByIndex.set(idx, refOut);
      }
    }

    // 3. Execute reference solution on all remaining hidden inputs (including large stress cases).
    const remainingIndices = inputs
      .map((_, idx) => idx)
      .filter((idx) => !refOutputsByIndex.has(idx));
    if (remainingIndices.length > 0) {
      const remainingRuns = await this.judge.executeBatch(
        referenceSolution,
        'python',
        remainingIndices.map((idx) => inputs[idx].input),
        timeLimit,
        memoryLimit,
      );
      for (let k = 0; k < remainingIndices.length; k++) {
        const idx = remainingIndices[k];
        const res = remainingRuns[k];
        if (!res || res.status !== 'SUCCESS') {
          return fail(
            'hidden',
            res
              ? this.formatExecFailure(`Reference solution on hidden test #${idx + 1}`, res)
              : `Reference solution produced no result on hidden test #${idx + 1}.`,
          );
        }
        if ((res.stdout || '').length > ARENA_MAX_IO_CHARS) {
          return fail(
            'hidden',
            `Reference solution output on hidden test #${idx + 1} exceeded ${ARENA_MAX_IO_CHARS} characters.`,
          );
        }
        refOutputsByIndex.set(idx, this.judge.normalizeOutput(res.stdout));
      }
    }

    return {
      status: 'validated',
      stage: 'done',
      error: null,
      tests: inputs.map((item, idx) => ({
        input: item.input,
        expectedOutput: refOutputsByIndex.get(idx) ?? '',
        kind: item.kind,
        checkBrute: bruteIndexSet.has(idx),
      })),
      summary,
    };
  }

  private toStudentView(problem: ArenaProblem, attempt: ArenaProblemAttempt | null) {
    const progress = this.toProgress(problem.xp, attempt);
    const hintRevealed = progress.hintUsed || progress.solved;
    return {
      id: problem.id,
      title: problem.title,
      arabicTitle: problem.arabicTitle,
      difficulty: problem.difficulty,
      difficultyIndex: problem.difficultyIndex,
      difficultyColor: problem.difficultyColor,
      xp: problem.xp,
      statement: problem.statement,
      inputSpec: problem.inputSpec,
      outputSpec: problem.outputSpec,
      constraints: this.constraintsOf(problem),
      examples: this.examplesOf(problem),
      note: problem.note,
      timeLimit: problem.timeLimit,
      memoryLimit: problem.memoryLimit,
      starterCode: problem.starterCode,
      imageUrl: this.imageUrlOf(problem),
      imageAlt: problem.imagePrompt,
      canBeExplainedByDiagrams: problem.canBeExplainedByDiagrams,
      // The hint text never leaves the server until it has been paid for (or the problem is solved).
      hint: hintRevealed ? problem.hint : null,
      hintRevealed,
      publishedAt: problem.publishedAt,
      progress,
    };
  }

  private toAdminView(
    problem: ArenaProblem,
    stats?: { attemptCount: number; solvedCount: number; hintCount: number },
  ) {
    const { imageData, ...rest } = problem;
    return {
      ...rest,
      constraints: this.constraintsOf(problem),
      examples: this.examplesOf(problem),
      imageUrl: imageData ? this.imageUrlOf(problem) : null,
      hasImage: Boolean(imageData),
      ...(stats ?? {}),
    };
  }
}

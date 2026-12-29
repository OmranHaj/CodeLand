import {
  Injectable,
  BadRequestException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { LearningService } from '../learning/learning.service.js';
import { RunCustomDto } from './dto/run-custom.dto.js';
import { RunTestsDto } from './dto/run-tests.dto.js';
import { SubmitCodeDto } from './dto/submit-code.dto.js';
import { CreateTestCaseDto } from './dto/create-testcase.dto.js';
import { AiJudgeDto } from './dto/ai-judge.dto.js';
import { CURRICULUM_ASSESSMENTS } from '../learning/curriculum-assessments.js';
import { algorithmTestSuite, type AlgorithmLanguage } from './algorithm-tests.js';
import { SubmissionStatus } from '@prisma/client';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';

export type JudgeStatus =
  | 'SUCCESS'
  | 'ACCEPTED'
  | 'WRONG_ANSWER'
  | 'COMPILATION_ERROR'
  | 'RUNTIME_ERROR'
  | 'TIME_LIMIT_EXCEEDED';

interface RemoteExecutionResult {
  status: 'SUCCESS' | 'COMPILATION_ERROR' | 'RUNTIME_ERROR' | 'TIME_LIMIT_EXCEEDED';
  stdout: string;
  stderr: string;
  compileError: string | null;
  executionTime: string | null;
  engine: 'judge0' | 'wandbox';
}

const JUDGE0_URL = 'https://ce.judge0.com';
// Judge0 is called with base64 so any bytes survive: without it, output it cannot send as
// UTF-8 text (GCC's curly quotes in every compile error, for one) makes it answer 400.
const toBase64 = (text: string) => Buffer.from(text || '', 'utf-8').toString('base64');
const fromBase64 = (text: string | null | undefined) => (text ? Buffer.from(text, 'base64').toString('utf-8') : '');
// Judge0's default MAX_SUBMISSION_BATCH_SIZE.
const JUDGE0_BATCH_SIZE = 20;
const JUDGE0_BATCH_POLL_MS = 1000;
const JUDGE0_BATCH_TIMEOUT_MS = Number(process.env.JUDGE0_BATCH_TIMEOUT_MS) || 120_000;

@Injectable()
export class JudgeService {
  private readonly logger = new Logger(JudgeService.name);

  // Judge0 CE language IDs
  private readonly judge0Languages: Record<string, number> = {
    cpp: 54,
    'c++': 54,
    c: 50,
    python: 71,
    py: 71,
    python3: 71,
    javascript: 63,
    js: 63,
    node: 63,
    // Modern Node for the code games' verifier (optional chaining, node:vm contexts).
    node22: 102,
  };

  // Wandbox compiler names
  private readonly wandboxCompilers: Record<string, string> = {
    cpp: 'gcc-head',
    'c++': 'gcc-head',
    c: 'gcc-head',
    python: 'cpython-head',
    py: 'cpython-head',
    python3: 'cpython-head',
    javascript: 'nodejs-head',
    js: 'nodejs-head',
    node: 'nodejs-head',
    node22: 'nodejs-head',
  };

  // Per-request timeout for the remote executors (Judge0 / Wandbox).
  private readonly httpTimeoutMs = Number(process.env.JUDGE_HTTP_TIMEOUT_MS) || 12000;

  constructor(
    private readonly prisma: PrismaService,
    private readonly learning: LearningService,
  ) {}

  /**
   * Normalize language key
   */
  private normalizeLanguage(lang: string = 'cpp'): string {
    const key = lang.trim().toLowerCase();
    if (key === 'node22') return key;
    if (key.includes('cpp') || key.includes('c++')) return 'cpp';
    if (key.includes('py')) return 'python';
    if (key.includes('js') || key.includes('script') || key.includes('node')) return 'javascript';
    return key;
  }

  /**
   * Execute code on Judge0 CE with Wandbox fallback
   */
  async executeCode(
    code: string,
    language: string = 'cpp',
    stdin: string = '',
    timeLimit: number = 2.0,
    memoryLimit: number = 128,
  ): Promise<RemoteExecutionResult> {
    const normalizedLang = this.normalizeLanguage(language);

    // Try Judge0 first
    try {
      const judge0Result = await this.executeJudge0(
        code,
        normalizedLang,
        stdin,
        timeLimit,
        memoryLimit,
      );
      return judge0Result;
    } catch (err: any) {
      this.logger.warn(
        `[Judge0] Execution failed or unavailable (${err?.message}). Falling back to Wandbox...`,
      );
    }

    // Fallback to Wandbox
    try {
      const wandboxResult = await this.executeWandbox(code, normalizedLang, stdin);
      return wandboxResult;
    } catch (fallbackErr: any) {
      this.logger.error(`[Wandbox Fallback] Also failed: ${fallbackErr?.message}`);
      throw new InternalServerErrorException(
        'Code execution services are currently unreachable. Please try again shortly.',
      );
    }
  }

  /**
   * Primary: Judge0 CE API
   */
  private async executeJudge0(
    code: string,
    language: string,
    stdin: string,
    timeLimit: number,
    memoryLimit: number,
  ): Promise<RemoteExecutionResult> {
    const languageId = this.judge0Languages[language] || 54;
    const url = `${JUDGE0_URL}/submissions/?base64_encoded=true&wait=true`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.httpTimeoutMs);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          source_code: toBase64(code),
          language_id: languageId,
          stdin: toBase64(stdin),
          cpu_time_limit: timeLimit || 2.0,
          memory_limit: (memoryLimit || 128) * 1024,
        }),
      });

      if (!res.ok) {
        throw new Error(`Judge0 responded with status ${res.status}`);
      }

      const data = await res.json();
      return this.mapJudge0Result({
        ...data,
        stdout: fromBase64(data.stdout),
        stderr: fromBase64(data.stderr),
        compile_output: fromBase64(data.compile_output),
        message: fromBase64(data.message),
      });
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /** Converts a (decoded) Judge0 submission into our execution result. */
  private mapJudge0Result(data: any): RemoteExecutionResult {
    const statusId = data.status?.id;

    let status: 'SUCCESS' | 'COMPILATION_ERROR' | 'RUNTIME_ERROR' | 'TIME_LIMIT_EXCEEDED' =
      'SUCCESS';
    let compileError: string | null = null;
    let stderr = data.stderr || '';

    if (statusId === 6) {
      status = 'COMPILATION_ERROR';
      compileError = data.compile_output || data.stderr || 'Compilation error';
    } else if (statusId === 5) {
      status = 'TIME_LIMIT_EXCEEDED';
      stderr = 'Time limit exceeded';
    } else if (statusId >= 7 && statusId <= 14) {
      status = 'RUNTIME_ERROR';
      stderr = data.stderr || data.message || `Runtime error (${data.status?.description || ''})`;
    } else if (statusId === 3 || statusId === 4) {
      // Status 3 is Accepted, Status 4 is Wrong Answer in judge context;
      // for custom run both mean execution finished normally
      status = 'SUCCESS';
    } else if (data.compile_output) {
      status = 'COMPILATION_ERROR';
      compileError = data.compile_output;
    }

    return {
      status,
      stdout: data.stdout || '',
      stderr: stderr || '',
      compileError,
      executionTime: data.time ? `${data.time}s` : null,
      engine: 'judge0',
    };
  }

  /**
   * Runs the same code against many inputs at once (Sunday Arena judging).
   *
   * Uses Judge0's batch API: one POST with up to 20 submissions, then polling
   * until all finish — measured ~2.5x faster than one request per test, and
   * far fewer requests under contest load. If the batch path fails for any
   * reason, it falls back to executeCode per input (Judge0 single, then
   * Wandbox), so a submission is never lost to a batch outage.
   * Results are returned in the same order as `stdins`.
   */
  async executeBatch(
    code: string,
    language: string,
    stdins: string[],
    timeLimit: number = 2.0,
    memoryLimit: number = 128,
  ): Promise<RemoteExecutionResult[]> {
    if (stdins.length === 0) return [];
    const normalizedLang = this.normalizeLanguage(language);
    try {
      const chunks: string[][] = [];
      for (let i = 0; i < stdins.length; i += JUDGE0_BATCH_SIZE) {
        chunks.push(stdins.slice(i, i + JUDGE0_BATCH_SIZE));
      }
      const results = await Promise.all(
        chunks.map((chunk) => this.executeJudge0Batch(code, normalizedLang, chunk, timeLimit, memoryLimit)),
      );
      return results.flat();
    } catch (err: any) {
      this.logger.warn(`[Judge0 batch] ${err?.message}. Falling back to one request per input...`);
    }

    const concurrency = Math.max(1, Number(process.env.ARENA_JUDGE_CONCURRENCY) || 5);
    const results: RemoteExecutionResult[] = new Array(stdins.length);
    let next = 0;
    await Promise.all(
      Array.from({ length: Math.min(concurrency, stdins.length) }, async () => {
        while (next < stdins.length) {
          const i = next++;
          results[i] = await this.executeCode(code, language, stdins[i], timeLimit, memoryLimit);
        }
      }),
    );
    return results;
  }

  private async executeJudge0Batch(
    code: string,
    language: string,
    stdins: string[],
    timeLimit: number,
    memoryLimit: number,
  ): Promise<RemoteExecutionResult[]> {
    const languageId = this.judge0Languages[language] || 54;

    const fetchJson = async (url: string, init?: RequestInit) => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.httpTimeoutMs);
      try {
        const res = await fetch(url, { ...init, signal: controller.signal });
        if (!res.ok) throw new Error(`Judge0 batch responded with status ${res.status}`);
        return res.json();
      } finally {
        clearTimeout(timeoutId);
      }
    };

    // base64 keeps any input/output bytes intact.
    const created: Array<{ token?: string; error?: unknown }> = await fetchJson(
      `${JUDGE0_URL}/submissions/batch?base64_encoded=true`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submissions: stdins.map((stdin) => ({
            source_code: toBase64(code),
            language_id: languageId,
            stdin: toBase64(stdin),
            cpu_time_limit: timeLimit || 2.0,
            memory_limit: (memoryLimit || 128) * 1024,
          })),
        }),
      },
    );
    if (!Array.isArray(created) || created.length !== stdins.length || created.some((c) => !c.token)) {
      throw new Error('Judge0 batch did not accept every submission');
    }

    const tokens = created.map((c) => c.token).join(',');
    const fields = 'token,stdout,stderr,compile_output,message,status,time';
    const deadline = Date.now() + JUDGE0_BATCH_TIMEOUT_MS;
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, JUDGE0_BATCH_POLL_MS));
      const { submissions } = await fetchJson(
        `${JUDGE0_URL}/submissions/batch?tokens=${tokens}&base64_encoded=true&fields=${fields}`,
      );
      // Status 1 = In Queue, 2 = Processing.
      if (Array.isArray(submissions) && submissions.every((s: any) => s?.status?.id > 2)) {
        return submissions.map((s: any) =>
          this.mapJudge0Result({
            ...s,
            stdout: fromBase64(s.stdout),
            stderr: fromBase64(s.stderr),
            compile_output: fromBase64(s.compile_output),
            message: fromBase64(s.message),
          }),
        );
      }
    }
    throw new Error(`Judge0 batch did not finish within ${JUDGE0_BATCH_TIMEOUT_MS / 1000}s`);
  }

  /**
   * Fallback: Wandbox API
   */
  private async executeWandbox(
    code: string,
    language: string,
    stdin: string,
  ): Promise<RemoteExecutionResult> {
    const compiler = this.wandboxCompilers[language] || 'gcc-head';
    const url = 'https://wandbox.org/api/compile.json';

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.httpTimeoutMs);

    const startTime = Date.now();

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          compiler,
          code,
          stdin: stdin || '',
        }),
      });

      if (!res.ok) {
        throw new Error(`Wandbox responded with status ${res.status}`);
      }

      const data: any = await res.json();
      const durationMs = Date.now() - startTime;
      const durationSec = (durationMs / 1000).toFixed(3);

      let status: 'SUCCESS' | 'COMPILATION_ERROR' | 'RUNTIME_ERROR' | 'TIME_LIMIT_EXCEEDED' =
        'SUCCESS';
      let compileError: string | null = null;
      let stderr = data.program_error || '';

      if (data.compiler_error && data.compiler_error.trim().length > 0) {
        status = 'COMPILATION_ERROR';
        compileError = data.compiler_error;
      } else if (data.signal === 'SIGXCPU' || data.signal === 'SIGKILL') {
        status = 'TIME_LIMIT_EXCEEDED';
        stderr = 'Time limit exceeded';
      } else if (data.status !== '0' && data.status !== 0) {
        status = 'RUNTIME_ERROR';
        stderr = data.program_error || data.signal || 'Runtime Error';
      }

      return {
        status,
        stdout: data.program_output || '',
        stderr: stderr || '',
        compileError,
        executionTime: `${durationSec}s`,
        engine: 'wandbox',
      };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Normalize stdout / expectedOutput for safe string comparison
   */
  normalizeOutput(str: string = ''): string {
    if (!str) return '';
    return str
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((line) => line.trimEnd())
      .join('\n')
      .trim();
  }

  /**
   * 1. POST /judge/run-custom (Free Console Run)
   */
  async runCustom(dto: RunCustomDto) {
    const result = await this.executeCode(
      dto.code,
      dto.language || 'cpp',
      dto.customInput || '',
    );

    return {
      mode: 'CUSTOM',
      status: result.status,
      stdout: result.stdout || '',
      stderr: result.stderr || '',
      compileError: result.compileError,
      executionTime: result.executionTime,
    };
  }

  /**
   * 2. POST /judge/run-tests/:challengeId (Run Sample Tests)
   */
  async runTests(challengeId: string, dto: RunTestsDto) {
    const challenge = await this.prisma.challenge.findUnique({
      where: { id: challengeId },
      include: {
        testCases: {
          orderBy: { order: 'asc' },
        },
      },
    });

    if (!challenge) {
      throw new NotFoundException(`Challenge with ID "${challengeId}" not found`);
    }

    const language = dto.language || challenge.language || 'cpp';
    // Never reveal hidden inputs/outputs through a sample run.
    const testCases = challenge.testCases.filter((tc) => !tc.isHidden);

    if (testCases.length === 0) {
      // Fallback: run code with empty stdin
      const singleRun = await this.executeCode(
        dto.code,
        language,
        '',
        challenge.timeLimit,
        challenge.memoryLimit,
      );
      return {
        mode: 'TESTS',
        challengeId,
        status: singleRun.status,
        passedTests: 0,
        totalTests: 0,
        testResults: [
          {
            testCaseId: 'default',
            order: 1,
            input: '',
            expectedOutput: '',
            actualOutput: singleRun.stdout,
            passed: false,
            executionTime: singleRun.executionTime,
          },
        ],
        compileError: singleRun.compileError,
      };
    }

    let passedTests = 0;
    let overallStatus: 'ACCEPTED' | 'WRONG_ANSWER' | 'COMPILATION_ERROR' | 'RUNTIME_ERROR' | 'TIME_LIMIT_EXCEEDED' =
      'ACCEPTED';
    let firstCompileError: string | null = null;
    const testResults: any[] = [];

    for (const tc of testCases) {
      const res = await this.executeCode(
        dto.code,
        language,
        tc.input || '',
        challenge.timeLimit,
        challenge.memoryLimit,
      );

      if (res.status === 'COMPILATION_ERROR') {
        overallStatus = 'COMPILATION_ERROR';
        firstCompileError = res.compileError;
        testResults.push({
          testCaseId: tc.id,
          order: tc.order,
          input: tc.input,
          expectedOutput: tc.expectedOutput,
          actualOutput: res.stdout,
          passed: false,
          executionTime: res.executionTime,
          error: res.compileError,
        });
        break; // Stop running remaining test cases on compile error
      }

      if (res.status === 'TIME_LIMIT_EXCEEDED') {
        if (overallStatus === 'ACCEPTED') overallStatus = 'TIME_LIMIT_EXCEEDED';
        testResults.push({
          testCaseId: tc.id,
          order: tc.order,
          input: tc.input,
          expectedOutput: tc.expectedOutput,
          actualOutput: '',
          passed: false,
          executionTime: res.executionTime,
          error: 'Time Limit Exceeded',
        });
        continue;
      }

      if (res.status === 'RUNTIME_ERROR') {
        if (overallStatus === 'ACCEPTED') overallStatus = 'RUNTIME_ERROR';
        testResults.push({
          testCaseId: tc.id,
          order: tc.order,
          input: tc.input,
          expectedOutput: tc.expectedOutput,
          actualOutput: res.stdout,
          passed: false,
          executionTime: res.executionTime,
          error: res.stderr || 'Runtime Error',
        });
        continue;
      }

      // Check output match
      const actualClean = this.normalizeOutput(res.stdout);
      const expectedClean = this.normalizeOutput(tc.expectedOutput);
      const isPassed = actualClean === expectedClean;

      if (isPassed) {
        passedTests++;
      } else {
        if (overallStatus === 'ACCEPTED') overallStatus = 'WRONG_ANSWER';
      }

      testResults.push({
        testCaseId: tc.id,
        order: tc.order,
        input: tc.input,
        expectedOutput: tc.expectedOutput,
        actualOutput: res.stdout,
        passed: isPassed,
        executionTime: res.executionTime,
      });
    }

    return {
      mode: 'TESTS',
      challengeId,
      status: overallStatus,
      passedTests,
      totalTests: testCases.length,
      testResults,
      compileError: firstCompileError,
    };
  }

  /**
   * 3. POST /judge/submit/:challengeId (Submit & Record in DB)
   */
  async submitChallenge(
    userId: string,
    challengeId: string,
    dto: SubmitCodeDto,
  ) {
    const challenge = await this.prisma.challenge.findUnique({
      where: { id: challengeId },
      include: {
        level: true,
        testCases: {
          orderBy: { order: 'asc' },
        },
      },
    });

    if (!challenge || challenge.status !== "published" || challenge.level.status !== "published") {
      throw new NotFoundException(`Challenge with ID "${challengeId}" not found`);
    }

    const language = dto.language || challenge.language || 'cpp';
    const testCases = challenge.testCases;
    if (!testCases.length) throw new BadRequestException('No test cases are configured for this challenge.');

    let passedTests = 0;
    const totalTests = Math.max(testCases.length, 1);
    let status: SubmissionStatus = SubmissionStatus.ACCEPTED;
    let errorMessage: string | null = null;
    let maxExecutionTime: number | null = null;

    // Execute all test cases (both public and hidden)
    for (const tc of testCases) {
      const res = await this.executeCode(
        dto.code,
        language,
        tc.input || '',
        challenge.timeLimit,
        challenge.memoryLimit,
      );

      if (res.executionTime) {
        const t = parseFloat(res.executionTime);
        if (!isNaN(t)) {
          maxExecutionTime = Math.max(maxExecutionTime || 0, t);
        }
      }

      if (res.status === 'COMPILATION_ERROR') {
        status = SubmissionStatus.COMPILATION_ERROR;
        errorMessage = res.compileError;
        break;
      }

      if (res.status === 'TIME_LIMIT_EXCEEDED') {
        if (status === SubmissionStatus.ACCEPTED) {
          status = SubmissionStatus.TIME_LIMIT_EXCEEDED;
          errorMessage = 'Time Limit Exceeded';
        }
        continue;
      }

      if (res.status === 'RUNTIME_ERROR') {
        if (status === SubmissionStatus.ACCEPTED) {
          status = SubmissionStatus.RUNTIME_ERROR;
          errorMessage = tc.isHidden ? 'Runtime Error on hidden test' : res.stderr || 'Runtime Error';
        }
        continue;
      }

      const actualClean = this.normalizeOutput(res.stdout);
      const expectedClean = this.normalizeOutput(tc.expectedOutput);

      if (actualClean === expectedClean) {
        passedTests++;
      } else {
        if (status === SubmissionStatus.ACCEPTED) {
          status = SubmissionStatus.WRONG_ANSWER;
          errorMessage = `Failed on test case ${tc.order + 1}`;
        }
      }
    }

    const submission = await this.prisma.codeSubmission.create({data: {userId, challengeId, code: dto.code, language, status, passedTests, totalTests, executionTime: maxExecutionTime, errorMessage}});
    // Record a single canonical completion (slug, not the database UUID) through the same XP lock.
    const completion = status === SubmissionStatus.ACCEPTED ? await this.learning.completeLesson(userId, challenge.level.slug, challenge.slug || challenge.id, 'challenge') : null;
    const xpAwarded = completion?.xpEarned ?? 0;

    return {
      submissionId: submission.id,
      status,
      passedTests,
      totalTests,
      executionTime: maxExecutionTime,
      errorMessage,
      xpEarned: xpAwarded,
      createdAt: submission.createdAt,
    };
  }

  /**
   * GET /judge/challenge/:challengeId
   */
  async getChallenge(challengeId: string) {
    const challenge = await this.prisma.challenge.findUnique({
      where: { id: challengeId },
      include: {
        testCases: {
          where: { isHidden: false },
          orderBy: { order: 'asc' },
          select: {
            id: true,
            order: true,
            input: true,
            expectedOutput: true,
            isHidden: true,
          },
        },
      },
    });

    if (!challenge) {
      throw new NotFoundException(`Challenge with ID "${challengeId}" not found`);
    }

    return challenge;
  }

  /**
   * GET /judge/submissions/:challengeId
   */
  async getSubmissions(userId: string, challengeId: string) {
    return this.prisma.codeSubmission.findMany({
      where: {
        userId,
        challengeId,
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
  }

  /**
   * POST /judge/testcases/:challengeId (Add testcase)
   */
  async createTestCase(challengeId: string, dto: CreateTestCaseDto) {
    const challenge = await this.prisma.challenge.findUnique({
      where: { id: challengeId },
    });
    if (!challenge) {
      throw new NotFoundException(`Challenge with ID "${challengeId}" not found`);
    }

    const order =
      typeof dto.order === 'number'
        ? dto.order
        : await this.prisma.testCase.count({ where: { challengeId } });

    return this.prisma.testCase.create({
      data: {
        challengeId,
        input: dto.input,
        expectedOutput: dto.expectedOutput,
        isHidden: Boolean(dto.isHidden),
        order,
      },
    });
  }

  /**
   * Run AI Judge evaluation using ai/check_submit.py
   */
  private resolveAlgoLanguage(requested?: string, fallback: string = 'cpp'): AlgorithmLanguage {
    const key = (requested || fallback || 'cpp').trim().toLowerCase();
    if (key === 'python' || key === 'py' || key === 'python3') return 'python';
    if (key === 'javascript' || key === 'js' || key === 'node') return 'javascript';
    return 'cpp';
  }

  private displayLanguageName(lang: string): string {
    const key = (lang || '').trim().toLowerCase();
    if (key === 'python' || key === 'py' || key === 'python3') return 'Python';
    if (key === 'javascript' || key === 'js' || key === 'node') return 'JavaScript';
    if (key === 'cpp' || key === 'c++') return 'C++';
    return lang || 'Unknown';
  }

  private inferLessonLanguage(levelSlug: string, lesson?: { blocks?: any }): string {
    const blocks = Array.isArray(lesson?.blocks) ? lesson.blocks : [];
    const task = blocks.find((b: any) => b?.type === 'coding-task');
    if (task && typeof task.language === 'string' && task.language.trim()) {
      return this.normalizeLanguage(task.language);
    }
    if (levelSlug.startsWith('algo-') || levelSlug.startsWith('cpp-')) return 'cpp';
    const byLevel: Record<string, string> = {
      'html-foundations': 'html',
      'css-styling': 'css',
      'javascript-core': 'javascript',
      'react-nexus': 'jsx',
      'project-showcase': 'jsx',
    };
    return byLevel[levelSlug] || 'cpp';
  }

  private buildServerAuthoredPrompt(levelSlug: string, lesson: any): string {
    const blocks = Array.isArray(lesson?.blocks) ? lesson.blocks : [];
    const task = blocks.find((b: any) => b?.type === 'coding-task');
    return [
      `Level: ${levelSlug}`,
      lesson?.title && `Lesson: ${lesson.title}`,
      lesson?.description && `Description: ${lesson.description}`,
      task?.language && `Language: ${task.language}`,
      task?.content && `Task: ${task.content}`,
      task?.sampleInput && `Sample input:\n${task.sampleInput}`,
      task?.expectedOutput && `Sample expected output:\n${task.expectedOutput}`,
      task?.timeComplexity && `Required time complexity: ${task.timeComplexity}`,
      task?.spaceComplexity && `Required space complexity: ${task.spaceComplexity}`,
      task?.starterHtml && `Page HTML:\n${task.starterHtml}`,
      task?.starterCss && `Starter stylesheet:\n${task.starterCss}`,
      task?.referenceCode && `Reference implementation:\n${task.referenceCode}`,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  private shouldRunHiddenTestsWithExecutor(language: string, studentCode: string): boolean {
    const normalized = this.normalizeLanguage(language);
    if (normalized === 'cpp') return true;
    if (normalized === 'javascript') {
      return !/\b(document|window|alert|confirm|prompt|localStorage|sessionStorage)\b/.test(studentCode || '');
    }
    return false;
  }

  private async evaluateAiWithHiddenTests(
    prompt: string,
    tests: Array<{ input: string; expectedOutput: string }>,
    dto: AiJudgeDto,
  ) {
    const hiddenSection =
      `HIDDEN SERVER-SIDE TEST CASES (CONFIDENTIAL — verify the student code strictly against EVERY case below. ` +
      `NEVER quote, copy, paraphrase, or reveal any hidden test input or expected output in feedback_en, feedback_ar, or failed_scenario. ` +
      `Refer to failures only by test number, e.g. "Hidden test 2".):\n` +
      tests
        .map(
          (t, i) =>
            `${i + 1}. Input/Scenario: ${t.input || '(none)'}\n   Expected output/behavior: ${t.expectedOutput}`,
        )
        .join('\n');
    return this.evaluateAiSubmission({
      ...dto,
      problemText: `${prompt}\n\n${hiddenSection}`,
    });
  }

  private async runExecutionTestsWithFeedback(
    code: string,
    language: string,
    inputs: string[],
    expectedAt: (i: number) => string,
    prompt: string,
    dto: AiJudgeDto,
    options: {
      timeLimit?: number;
      memoryLimit?: number;
      hideTestNumbers?: boolean;
    } = {},
  ) {
    type Verdict = Awaited<ReturnType<JudgeService['evaluateAiSubmission']>>['verdict'];
    let result: Awaited<ReturnType<JudgeService['evaluateAiSubmission']>>;
    try {
      const runs = await this.executeBatch(code, language, inputs, options.timeLimit, options.memoryLimit);
      let verdict: Verdict = 'Accepted';
      let passed = 0;
      let firstFailedIndex = -1;
      let firstCompileError: string | null = null;
      for (let i = 0; i < inputs.length; i++) {
        const run = runs[i];
        if (!run) throw new Error('Judge returned an incomplete result.');
        const current: Verdict =
          run.status === 'COMPILATION_ERROR'
            ? 'Compilation Error'
            : run.status === 'TIME_LIMIT_EXCEEDED'
              ? 'Time Limit Exceeded'
              : run.status === 'RUNTIME_ERROR'
                ? 'Run Time Error'
                : this.normalizeOutput(run.stdout) === this.normalizeOutput(expectedAt(i))
                  ? 'Accepted'
                  : 'Wrong Answer';
        if (current === 'Accepted') passed++;
        else if (verdict === 'Accepted') {
          verdict = current;
          firstFailedIndex = i;
          if (current === 'Compilation Error') firstCompileError = run.compileError;
        }
      }
      const failedScenario =
        verdict === 'Accepted'
          ? 'None'
          : verdict === 'Compilation Error'
            ? firstCompileError || 'Compilation Error'
            : verdict === 'Time Limit Exceeded' && firstFailedIndex >= 0 && options.hideTestNumbers
              ? `Time Limit Exceeded on hidden test ${firstFailedIndex + 1}`
              : verdict === 'Run Time Error' && firstFailedIndex >= 0 && options.hideTestNumbers
                ? `Runtime Error on hidden test ${firstFailedIndex + 1}`
                : options.hideTestNumbers && firstFailedIndex >= 0
                  ? `Passed ${passed}/${inputs.length} server tests (failed hidden test ${firstFailedIndex + 1})`
                  : `Passed ${passed}/${inputs.length} server tests`;
      result = {
        verdict,
        failed_scenario: failedScenario,
        feedback_en:
          verdict === 'Accepted'
            ? `Your solution passed all server tests (${passed}/${inputs.length}).`
            : `Your solution passed ${passed}/${inputs.length} server tests. Review your logic and edge cases.`,
        feedback_ar:
          verdict === 'Accepted'
            ? `نجح الحل في جميع الاختبارات (${passed}/${inputs.length}).`
            : `لم يجتز الحل جميع الاختبارات (${passed}/${inputs.length}). راجع منطق الحل والحالات الحدية.`,
      };
    } catch (error) {
      this.logger.warn('Curriculum execution service unavailable: ' + String(error));
      return {
        verdict: 'Run Time Error' as const,
        failed_scenario: 'Execution service unavailable',
        feedback_en: 'Could not reach the code execution service. Please try again.',
        feedback_ar: 'تعذر الاتصال بمحرك التنفيذ. يرجى إعادة المحاولة.',
        judge_error: true,
      };
    }
    // Always ask Gemini for bilingual feedback matching the code and task;
    // the real execution verdict is authoritative and never overridden.
    try {
      const feedback = await this.evaluateAiSubmission({
        ...dto,
        problemText:
          `${prompt}\n\n` +
          `AUTHORITATIVE JUDGE VERDICT: ${result.verdict}\n` +
          `Server tests passed: ${result.verdict === 'Accepted' ? `${inputs.length}/${inputs.length}` : result.failed_scenario}\n` +
          `Explain in both English (feedback_en) and Arabic (feedback_ar) how well the student's code matches the required task and why it received this verdict. Do not override the verdict or reveal hidden tests.`,
      });
      if (!feedback.judge_error) {
        if (feedback.feedback_en?.trim()) result.feedback_en = feedback.feedback_en.trim();
        if (feedback.feedback_ar?.trim()) result.feedback_ar = feedback.feedback_ar.trim();
      }
    } catch {
      /* the real verdict and bilingual fallback message are sufficient if AI is offline */
    }
    return result;
  }

  private async persistCurriculumAttempt(
    userId: string,
    levelSlug: string,
    unitSlug: string,
    unitType: string,
    studentCode: string,
    method: string,
    result: Awaited<ReturnType<JudgeService['evaluateAiSubmission']>>,
  ) {
    const combinedFeedback = [result.feedback_en?.trim(), result.feedback_ar?.trim()].filter(Boolean).join('\n');
    if (!result.judge_error) {
      await this.prisma.curriculumAttempt.create({
        data: { userId, levelSlug, unitSlug, unitType, sourceCode: studentCode, verdict: result.verdict, method, feedback: combinedFeedback },
      });
      if (levelSlug === 'project-showcase') {
        await this.prisma.projectSubmission.create({
          data: {
            userId,
            levelId: levelSlug,
            sourceCode: studentCode,
            reviewChecks: { unitSlug, verdict: result.verdict, method, feedback_en: result.feedback_en || '', feedback_ar: result.feedback_ar || '', feedback: combinedFeedback },
            score: result.verdict === 'Accepted' ? 100 : 0,
            passed: result.verdict === 'Accepted',
          },
        });
      }
    }
  }

  private async evaluateAlgoWithoutHiddenTests(
    userId: string,
    levelSlug: string,
    unitSlug: string,
    lesson: any,
    dto: AiJudgeDto,
  ) {
    const lang = this.resolveAlgoLanguage(dto.language, 'cpp');
    const langName = this.displayLanguageName(lang);
    const isAuthored = Array.isArray(lesson?.blocks) && lesson.blocks.some((block: any) => block?.type === 'lesson-builder');
    const promptBase = isAuthored ? this.buildServerAuthoredPrompt(levelSlug, lesson) : dto.problemText;
    const prompt = `${promptBase}\n\nSelected programming language: ${langName}`;
    try {
      const run = await this.executeCode(dto.studentCode, lang, dto.customInput || '');
      if (run.status !== 'SUCCESS') {
        const verdict = run.status === 'COMPILATION_ERROR' ? 'Compilation Error' : run.status === 'TIME_LIMIT_EXCEEDED' ? 'Time Limit Exceeded' : 'Run Time Error';
        const detail = (run.compileError || run.stderr || verdict).slice(0, 2000);
        const fallbackResult = {
          verdict: verdict as Awaited<ReturnType<JudgeService['evaluateAiSubmission']>>['verdict'],
          failed_scenario: run.compileError || run.stderr || verdict,
          feedback_en: `Your ${langName} code failed during execution with verdict: ${verdict}.`,
          feedback_ar: `لم ينجح تنفيذ كود ${langName}: ${verdict}.`,
        };
        try {
          const feedback = await this.evaluateAiSubmission({
            ...dto,
            language: lang,
            problemText:
              `${prompt}\n\n` +
              `AUTHORITATIVE JUDGE VERDICT: ${verdict}\n` +
              `Compiler/runtime output:\n${detail}\n` +
              `Check whether the code matches ${langName} and explain the error in both English (feedback_en) and Arabic (feedback_ar). Do not override the verdict.`,
          });
          if (!feedback.judge_error) {
            if (feedback.feedback_en?.trim()) fallbackResult.feedback_en = feedback.feedback_en.trim();
            if (feedback.feedback_ar?.trim()) fallbackResult.feedback_ar = feedback.feedback_ar.trim();
          }
        } catch { /* fallback above suffices */ }
        await this.persistCurriculumAttempt(userId, levelSlug, unitSlug, 'lesson', dto.studentCode, 'execution-and-ai-review', fallbackResult);
        return { ...fallbackResult, method: 'execution-and-ai-review' };
      }
      const aiResult = await this.evaluateAiSubmission({
        ...dto,
        language: lang,
        problemText: `${prompt}\nObserved run output: ${run.stdout.slice(0, 2000)}`,
      });
      await this.persistCurriculumAttempt(userId, levelSlug, unitSlug, 'lesson', dto.studentCode, 'execution-and-ai-review', aiResult);
      return { ...aiResult, method: 'execution-and-ai-review' };
    } catch {
      return {
        verdict: 'Run Time Error' as const,
        failed_scenario: 'Execution service unavailable',
        feedback_en: 'Could not reach the code execution service. Please try again.',
        feedback_ar: 'تعذر الاتصال بمحرك التنفيذ. يرجى إعادة المحاولة.',
        judge_error: true,
      };
    }
  }

  /** Grade original curriculum against server-owned assignments; preserve the lesson-builder flow unless hidden tests are attached. */
  async evaluateCurriculumSubmission(userId: string, dto: AiJudgeDto) {
    const levelSlug = dto.levelId?.trim().toLowerCase();
    const unitSlug = dto.lessonId?.trim().toLowerCase();
    const assessment = levelSlug && unitSlug ? CURRICULUM_ASSESSMENTS[`${levelSlug}/${unitSlug}`] : undefined;
    const level =
      levelSlug && unitSlug && this.prisma.level?.findUnique
        ? await this.prisma.level.findUnique({
            where: { slug: levelSlug },
            include: {
              lessons: {
                where: { status: 'published' },
                include: { testCases: { orderBy: { order: 'asc' } } },
              },
              challenges: { where: { status: 'published' }, include: { testCases: true } },
            },
          })
        : null;

    if (!assessment) {
      if (!levelSlug || !unitSlug || !level || level.status !== 'published') {
        return this.evaluateAiSubmission(dto);
      }
      const lesson = level.lessons.find((item) => item.slug === unitSlug);
      const hiddenTests = Array.isArray((lesson as any)?.testCases) ? (lesson as any).testCases : [];
      if (!lesson) {
        return this.evaluateAiSubmission(dto);
      }
      if (!hiddenTests.length) {
        if (levelSlug.startsWith('algo-') && dto.language) {
          return this.evaluateAlgoWithoutHiddenTests(userId, levelSlug, unitSlug, lesson, dto);
        }
        return this.evaluateAiSubmission(dto);
      }
      const isAuthored = Array.isArray(lesson.blocks) && lesson.blocks.some((block: any) => block?.type === 'lesson-builder');
      const language = levelSlug.startsWith('algo-') && dto.language
        ? this.resolveAlgoLanguage(dto.language, this.inferLessonLanguage(levelSlug, lesson))
        : this.inferLessonLanguage(levelSlug, lesson);
      const prompt = isAuthored ? this.buildServerAuthoredPrompt(levelSlug, lesson) : dto.problemText;
      let method: string;
      let result: Awaited<ReturnType<JudgeService['evaluateAiSubmission']>>;
      if (this.shouldRunHiddenTestsWithExecutor(language, dto.studentCode)) {
        method = 'execution-tests';
        result = await this.runExecutionTestsWithFeedback(
          dto.studentCode,
          language,
          hiddenTests.map((t: any) => t.input),
          (i) => hiddenTests[i].expectedOutput,
          prompt,
          { ...dto, language },
          { hideTestNumbers: true },
        );
      } else {
        method = 'ai-hidden-tests';
        result = await this.evaluateAiWithHiddenTests(prompt, hiddenTests, { ...dto, language });
      }
      await this.persistCurriculumAttempt(userId, levelSlug, unitSlug, 'lesson', dto.studentCode, method, result);
      return { ...result, method };
    }

    if (!levelSlug || !unitSlug) return this.evaluateAiSubmission(dto);
    if (!level || level.status !== 'published') throw new NotFoundException('Curriculum level is not published.');
    const lesson = level.lessons.find(item => item.slug === unitSlug);
    const challenge = level.challenges.find(item => item.slug === unitSlug || item.id === unitSlug || (levelSlug.startsWith('algo-') && item.slug === `${unitSlug}-quiz`));
    const isAuthored = Array.isArray(lesson?.blocks) && lesson.blocks.some((block: any) => block?.type === 'lesson-builder');
    if (isAuthored) {
      const hiddenTests = Array.isArray((lesson as any)?.testCases) ? (lesson as any).testCases : [];
      if (!hiddenTests.length) {
        if (levelSlug.startsWith('algo-') && dto.language) {
          return this.evaluateAlgoWithoutHiddenTests(userId, levelSlug, unitSlug, lesson, dto);
        }
        return this.evaluateAiSubmission(dto);
      }
      const language = levelSlug.startsWith('algo-') && dto.language
        ? this.resolveAlgoLanguage(dto.language, this.inferLessonLanguage(levelSlug, lesson))
        : this.inferLessonLanguage(levelSlug, lesson);
      const prompt = this.buildServerAuthoredPrompt(levelSlug, lesson);
      let method: string;
      let result: Awaited<ReturnType<JudgeService['evaluateAiSubmission']>>;
      if (this.shouldRunHiddenTestsWithExecutor(language, dto.studentCode)) {
        method = 'execution-tests';
        result = await this.runExecutionTestsWithFeedback(
          dto.studentCode,
          language,
          hiddenTests.map((t: any) => t.input),
          (i) => hiddenTests[i].expectedOutput,
          prompt,
          { ...dto, language },
          { hideTestNumbers: true },
        );
      } else {
        method = 'ai-hidden-tests';
        result = await this.evaluateAiWithHiddenTests(prompt, hiddenTests, { ...dto, language });
      }
      await this.persistCurriculumAttempt(userId, levelSlug, unitSlug, 'lesson', dto.studentCode, method, result);
      return { ...result, method };
    }
    if (!(assessment.kind === 'lesson' ? lesson : challenge)) throw new NotFoundException('Curriculum unit is not published.');
    const executionLanguage = levelSlug.startsWith('algo-')
      ? this.resolveAlgoLanguage(dto.language, assessment.language)
      : assessment.language;
    const suite = levelSlug.startsWith('algo-') ? algorithmTestSuite(unitSlug, dto.studentCode, executionLanguage as AlgorithmLanguage) : null;
    const lessonHiddenTests = assessment.kind === 'lesson' && Array.isArray((lesson as any)?.testCases) ? (lesson as any).testCases : [];
    const useSuite = !!suite && !(lessonHiddenTests.length > 0 && executionLanguage === 'cpp' && /\bint\s+main\s*\(/.test(dto.studentCode));
    const tests = !useSuite ? (assessment.kind === 'challenge' ? challenge?.testCases || [] : lessonHiddenTests) : [];
    let method = 'ai-review';
    let result: Awaited<ReturnType<JudgeService['evaluateAiSubmission']>>;
    if (useSuite || tests.length) {
      if (!useSuite && assessment.kind === 'lesson' && !this.shouldRunHiddenTestsWithExecutor(executionLanguage, dto.studentCode)) {
        method = 'ai-hidden-tests';
        result = await this.evaluateAiWithHiddenTests(assessment.prompt, tests, { ...dto, language: executionLanguage });
      } else {
        method = 'execution-tests';
        const inputs = useSuite ? suite!.inputs : tests.map((test: any) => test.input);
        const promptWithLang = levelSlug.startsWith('algo-')
          ? `${assessment.prompt}\n\nSelected programming language: ${this.displayLanguageName(executionLanguage)}`
          : assessment.prompt;
        result = await this.runExecutionTestsWithFeedback(
          useSuite ? suite!.code : dto.studentCode,
          executionLanguage,
          inputs,
          (i) => (useSuite ? suite!.expected : tests[i].expectedOutput),
          promptWithLang,
          { ...dto, language: executionLanguage },
          {
            timeLimit: challenge?.timeLimit,
            memoryLimit: challenge?.memoryLimit,
            hideTestNumbers: !useSuite && assessment.kind === 'lesson',
          },
        );
      }
    } else {
      // For program-based C++ exercises without configured hidden cases, real execution
      // catches compiler/runtime failures before the existing AI rubric review.
      if (assessment.language === 'cpp') {
        method = 'execution-and-ai-review';
        try {
          const run = await this.executeCode(dto.studentCode, 'cpp', dto.customInput || '');
          if (run.status !== 'SUCCESS') {
            const verdict = run.status === 'COMPILATION_ERROR' ? 'Compilation Error' : run.status === 'TIME_LIMIT_EXCEEDED' ? 'Time Limit Exceeded' : 'Run Time Error';
            const detail = (run.compileError || run.stderr || verdict).slice(0, 2000);
            result = {
              verdict,
              failed_scenario: run.compileError || run.stderr || verdict,
              feedback_en: `Your code failed during real execution with verdict: ${verdict}.`,
              feedback_ar: `لم ينجح التنفيذ الفعلي للكود: ${verdict}.`,
            };
            try {
              const feedback = await this.evaluateAiSubmission({
                ...dto,
                problemText:
                  `${assessment.prompt}\n\n` +
                  `AUTHORITATIVE JUDGE VERDICT: ${verdict}\n` +
                  `Compiler/runtime output:\n${detail}\n` +
                  `Explain in both English (feedback_en) and Arabic (feedback_ar) what caused the error and how to fix it without giving away the full solution. Do not override the verdict.`,
              });
              if (!feedback.judge_error) {
                if (feedback.feedback_en?.trim()) result.feedback_en = feedback.feedback_en.trim();
                if (feedback.feedback_ar?.trim()) result.feedback_ar = feedback.feedback_ar.trim();
              }
            } catch {
              /* fallback bilingual message above is sufficient if AI is offline */
            }
          } else {
            result = await this.evaluateAiSubmission({ ...dto, problemText: assessment.prompt + `\nObserved run output: ${run.stdout.slice(0,2000)}` });
          }
        } catch {
          return {
            verdict: 'Run Time Error',
            failed_scenario: 'Execution service unavailable',
            feedback_en: 'Could not reach the code execution service. Please try again.',
            feedback_ar: 'تعذر الاتصال بمحرك التنفيذ. يرجى إعادة المحاولة.',
            judge_error: true,
          };
        }
      } else result = await this.evaluateAiSubmission({ ...dto, problemText: assessment.prompt });
    }
    await this.persistCurriculumAttempt(userId, levelSlug, unitSlug, assessment.kind, dto.studentCode, method, result);
    return { ...result, method };
  }

  async evaluateAiSubmission(dto: AiJudgeDto): Promise<{
    verdict: 'Accepted' | 'Wrong Answer' | 'Time Limit Exceeded' | 'Memory Limit Exceeded' | 'Run Time Error' | 'Compilation Error';
    failed_scenario: string;
    feedback_en?: string;
    feedback_ar: string;
    /** Set when the judge itself failed (timeout, spawn/parse error, model error). */
    judge_error?: boolean;
  }> {
    let runnerPath = path.resolve(process.cwd(), 'src', 'judge', 'ai_runner.py');
    if (!fs.existsSync(runnerPath)) {
      runnerPath = path.resolve(process.cwd(), 'dist', 'judge', 'ai_runner.py');
    }
    if (!fs.existsSync(runnerPath)) {
      runnerPath = path.resolve(process.cwd(), '..', 'backend', 'src', 'judge', 'ai_runner.py');
    }

    return new Promise((resolve) => {
      const pythonProcess = spawn('python', [runnerPath], {
        env: {
          ...process.env,
          PYTHONIOENCODING: 'utf-8',
        },
      });

      let stdoutData = '';
      let stderrData = '';

      pythonProcess.stdout.on('data', (chunk) => {
        stdoutData += chunk.toString('utf-8');
      });

      pythonProcess.stderr.on('data', (chunk) => {
        stderrData += chunk.toString('utf-8');
      });

      pythonProcess.stdin.on('error', () => {
        // Suppress EPIPE if Python terminates early
      });

      const timer = setTimeout(() => {
        try {
          pythonProcess.kill();
        } catch {}
        resolve({
          verdict: 'Time Limit Exceeded',
          failed_scenario: 'AI Evaluation timed out after 45 seconds',
          judge_error: true,
          feedback_en: 'AI evaluation took longer than expected. Please try again.',
          feedback_ar: 'استغرق التحقق وقتاً أطول من المتوقع، يرجى إعادة المحاولة.',
        });
      }, 45000);

      pythonProcess.on('close', () => {
        clearTimeout(timer);
        try {
          const prefix = '__AI_JUDGE_RESULT__';
          const idx = stdoutData.indexOf(prefix);
          if (idx !== -1) {
            const jsonStr = stdoutData.slice(idx + prefix.length).trim();
            const parsed = JSON.parse(jsonStr);
            return resolve(parsed);
          }
          const firstBrace = stdoutData.indexOf('{');
          const lastBrace = stdoutData.lastIndexOf('}');
          if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
            const jsonStr = stdoutData.substring(firstBrace, lastBrace + 1);
            const parsed = JSON.parse(jsonStr);
            return resolve(parsed);
          }
          this.logger.error(`[AI Judge] Failed to parse stdout: ${stdoutData} | stderr: ${stderrData}`);
          resolve({
            verdict: 'Run Time Error',
            failed_scenario: stderrData || 'Unknown Python process error',
            judge_error: true,
            feedback_en: 'The AI judge could not analyze your code right now. Please try again.',
            feedback_ar: 'تعذر على المصحح الذكي تحليل الكود حالياً. يرجى إعادة المحاولة.',
          });
        } catch (e: any) {
          this.logger.error(`[AI Judge] Exception: ${e?.message}`);
          resolve({
            verdict: 'Run Time Error',
            failed_scenario: e?.message,
            judge_error: true,
            feedback_en: 'An unexpected error occurred while processing the evaluation result.',
            feedback_ar: 'حدث خطأ غير متوقع أثناء معالجة النتيجة.',
          });
        }
      });

      pythonProcess.on('error', (err) => {
        clearTimeout(timer);
        this.logger.error(`[AI Judge] Spawn error: ${err?.message}`);
        resolve({
          verdict: 'Run Time Error',
          failed_scenario: err?.message,
          judge_error: true,
          feedback_en: 'Could not start the Python environment for AI evaluation.',
          feedback_ar: 'تعذر تشغيل بيئة بايثون للتحقق الذكي.',
        });
      });

      const payload = JSON.stringify({
        problem_text: dto.problemText,
        student_code: dto.studentCode,
        expected_language: dto.language || undefined,
      });

      pythonProcess.stdin.end(payload, 'utf-8');
    });
  }
}

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { ArenaProblemsService } from './arena-problems.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { JudgeService } from '../judge/judge.service.js';
import { ArenaProblemGeneratorService } from './arena-problem-generator.service.js';
import { ArenaContestsService } from './arena-contests.service.js';
import { LearningService } from '../learning/learning.service.js';

type ProblemRow = Record<string, any>;
type TestRow = { id: string; problemId: string; order: number; kind: string; input: string; expectedOutput: string };

const makeProblem = (id: string, overrides: Record<string, any> = {}): ProblemRow => ({
  id,
  status: 'DRAFT',
  xp: 100,
  title: `Problem ${id}`,
  arabicTitle: null,
  difficulty: 'Medium',
  difficultyIndex: 0,
  difficultyColor: '#a855f7',
  statement: 'Given n, print 2*n.',
  taskDescription: null,
  inputSpec: 'One integer n',
  outputSpec: '2*n',
  constraints: ['1 <= n <= 1000'],
  examples: [{ input: '2', output: '4', explanation: '' }],
  note: null,
  hint: 'Multiply by 2.',
  timeLimit: '2 seconds',
  memoryLimit: '128 megabytes',
  starterCode: {},
  formattedProblem: 'text',
  imageData: null,
  imageMimeType: null,
  imagePrompt: null,
  canBeExplainedByDiagrams: false,
  storyPart: null,
  coreIdea: null,
  sourceDescription: 'Contest story',
  generationMode: 'contest',
  batchId: 'batch-1',
  rawOutput: {},
  referenceSolution: null,
  bruteForceSolution: null,
  validationStatus: 'unvalidated',
  validationError: null,
  createdById: 'admin-1',
  publishedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

describe('ArenaProblemsService — Hidden Test Generator & Validator', () => {
  let problems: Map<string, ProblemRow>;
  let tests: TestRow[];
  let attemptCounts: Map<string, number>;
  let auditLogs: any[];
  let idSeq: number;
  let prisma: any;
  let judge: any;
  let generator: any;
  let contests: any;
  let learning: any;
  let service: ArenaProblemsService;

  const execPythonMock = (code: string, _lang: string, stdins: string[]) => {
    return stdins.map((stdin) => {
      if (code.includes('TIMEOUT')) {
        return { status: 'TIME_LIMIT_EXCEEDED', stdout: '', stderr: 'Time limit exceeded', compileError: null, executionTime: '2.00s' };
      }
      if (code.includes('SYNTAX_ERR')) {
        return { status: 'COMPILATION_ERROR', stdout: '', stderr: '', compileError: 'SyntaxError: invalid syntax', executionTime: null };
      }
      if (code.includes('WRONG_REF')) {
        return { status: 'SUCCESS', stdout: `${Number(stdin) + 1}\n`, stderr: '', compileError: null, executionTime: '0.01s' };
      }
      if (code.includes('WRONG_BRUTE')) {
        // Matches example "2" -> "4", disagrees on hidden small input.
        const n = Number(stdin);
        return { status: 'SUCCESS', stdout: `${n === 2 ? 4 : n * 2 + 1}\n`, stderr: '', compileError: null, executionTime: '0.01s' };
      }
      if (code.includes('SQUARE')) {
        const n = Number(stdin);
        return { status: 'SUCCESS', stdout: `${n * n}\n`, stderr: '', compileError: null, executionTime: '0.01s' };
      }
      return { status: 'SUCCESS', stdout: `${Number(stdin) * 2}\n`, stderr: '', compileError: null, executionTime: '0.01s' };
    });
  };

  beforeEach(() => {
    idSeq = 1;
    auditLogs = [];
    attemptCounts = new Map();
    tests = [];
    problems = new Map([
      ['p-1', makeProblem('p-1', { difficultyIndex: 0 })],
      ['p-2', makeProblem('p-2', { difficultyIndex: 1, examples: [{ input: '3', output: '9', explanation: '' }] })],
      ['p-3', makeProblem('p-3', { difficultyIndex: 2 })],
      ['p-4', makeProblem('p-4', { difficultyIndex: 3 })],
      ['p-5', makeProblem('p-5', { difficultyIndex: 4 })],
      ['p-6', makeProblem('p-6', { difficultyIndex: 5 })],
    ]);

    prisma = {
      arenaProblem: {
        findUnique: vi.fn(async ({ where }: any) => {
          const row = problems.get(where.id);
          return row ? { ...row } : null;
        }),
        findFirst: vi.fn(async ({ where }: any) => {
          const row = problems.get(where.id);
          if (!row || (where.status && row.status !== where.status)) return null;
          return { ...row, contest: { id: 'batch-1', status: 'CURRENT' } };
        }),
        findMany: vi.fn(async () =>
          Array.from(problems.values()).map((p) => ({
            ...p,
            _count: {
              attempts: attemptCounts.get(p.id) ?? 0,
              testCases: tests.filter((t) => t.problemId === p.id).length,
            },
          })),
        ),
        update: vi.fn(async ({ where, data }: any) => {
          const row = problems.get(where.id);
          const next = { ...row, ...data };
          problems.set(where.id, next);
          return next;
        }),
      },
      arenaProblemAttempt: {
        count: vi.fn(async ({ where }: any) => attemptCounts.get(where.problemId) ?? 0),
        groupBy: vi.fn(async () => []),
        findUnique: vi.fn(async () => null),
      },
      arenaRegistration: {
        findUnique: vi.fn(async () => ({ id: 'reg-1' })),
      },
      arenaTestCase: {
        findMany: vi.fn(async ({ where }: any) =>
          tests
            .filter((t) => t.problemId === where.problemId)
            .sort((a, b) => a.order - b.order)
            .map((t) => ({ ...t })),
        ),
        groupBy: vi.fn(async ({ where }: any) => {
          const map = new Map<string, number>();
          for (const t of tests) {
            if (where.kind && t.kind !== where.kind) continue;
            map.set(t.problemId, (map.get(t.problemId) ?? 0) + 1);
          }
          return Array.from(map.entries()).map(([problemId, count]) => ({ problemId, _count: { _all: count } }));
        }),
        create: vi.fn(async ({ data }: any) => {
          const row: TestRow = { id: `t-${idSeq++}`, ...data };
          tests.push(row);
          return row;
        }),
        deleteMany: vi.fn(async ({ where }: any) => {
          const before = tests.length;
          tests = tests.filter((t) => {
            if (t.problemId !== where.problemId) return true;
            if (where.id?.in) return !where.id.in.includes(t.id);
            if (where.id) return t.id !== where.id;
            return false;
          });
          return { count: before - tests.length };
        }),
      },
      adminAuditLog: {
        create: vi.fn(async ({ data }: any) => {
          auditLogs.push(data);
          return data;
        }),
      },
      $transaction: vi.fn(async (arg: any) => (typeof arg === 'function' ? arg(prisma) : Promise.all(arg))),
    };

    judge = {
      normalizeOutput: (str = '') =>
        str.replace(/\r\n/g, '\n').split('\n').map((l) => l.trimEnd()).join('\n').trim(),
      executeBatch: vi.fn(async (code: string, lang: string, stdins: string[]) => execPythonMock(code, lang, stdins)),
      evaluateAiSubmission: vi.fn(),
    };
    generator = { generateContest: vi.fn() };
    contests = { stageOf: vi.fn(() => 'live') };
    learning = { recordActivityAndStreak: vi.fn() };

    service = new ArenaProblemsService(
      prisma as PrismaService,
      generator as ArenaProblemGeneratorService,
      judge as JudgeService,
      contests as ArenaContestsService,
      learning as LearningService,
    );
  });

  it('generates and saves hidden tests for problem 1 only without touching problems 2-6 or calling Gemini', async () => {
    const gen = await service.generateAndValidateHiddenTests('admin-1', 'p-1', {
      referenceSolution: 'REF_DOUBLE',
      bruteForceSolution: 'BRUTE_DOUBLE',
      generatorType: 'single_int',
      params: { minVal: 1, maxVal: 500 },
      count: 6,
      seed: 42,
    });

    expect(gen.status).toBe('validated');
    expect(gen.tests).toHaveLength(6);
    expect(gen.summary.total).toBe(6);
    expect(gen.summary.bruteChecked).toBeGreaterThan(0);
    // Nothing saved yet before explicit approval.
    expect(tests).toHaveLength(0);
    expect(judge.evaluateAiSubmission).not.toHaveBeenCalled();
    expect(generator.generateContest).not.toHaveBeenCalled();

    const saved = await service.saveGeneratedHiddenTests('admin-1', 'p-1', {
      referenceSolution: 'REF_DOUBLE',
      bruteForceSolution: 'BRUTE_DOUBLE',
      inputs: gen.tests.map((t) => ({ input: t.input, kind: t.kind, checkBrute: t.checkBrute })),
      mode: 'replace',
      keepManual: true,
    });

    expect(saved.hiddenTestCount).toBe(6);
    expect(saved.hiddenTestStatus).toBe('validated');
    expect(tests.filter((t) => t.problemId === 'p-1')).toHaveLength(6);
    for (const otherId of ['p-2', 'p-3', 'p-4', 'p-5', 'p-6']) {
      expect(tests.filter((t) => t.problemId === otherId)).toHaveLength(0);
      expect(problems.get(otherId)?.validationStatus).toBe('unvalidated');
    }
    expect(judge.evaluateAiSubmission).not.toHaveBeenCalled();
  });

  it('generates independent tests for problem 2 without affecting problem 1', async () => {
    const g1 = await service.generateAndValidateHiddenTests('admin-1', 'p-1', {
      referenceSolution: 'REF_DOUBLE',
      generatorType: 'single_int',
      params: { minVal: 1, maxVal: 50 },
      count: 4,
      seed: 1,
    });
    await service.saveGeneratedHiddenTests('admin-1', 'p-1', {
      referenceSolution: 'REF_DOUBLE',
      inputs: g1.tests.map((t) => ({ input: t.input, kind: t.kind })),
      mode: 'replace',
    });

    const g2 = await service.generateAndValidateHiddenTests('admin-1', 'p-2', {
      referenceSolution: 'SQUARE',
      generatorType: 'custom',
      customInputs: ['4', '10'],
    });
    expect(g2.status).toBe('validated');
    expect(g2.tests.map((t) => t.expectedOutput)).toEqual(['16', '100']);
    await service.saveGeneratedHiddenTests('admin-1', 'p-2', {
      referenceSolution: 'SQUARE',
      inputs: g2.tests.map((t) => ({ input: t.input, kind: t.kind })),
      mode: 'replace',
    });

    expect(tests.filter((t) => t.problemId === 'p-1')).toHaveLength(4);
    expect(tests.filter((t) => t.problemId === 'p-2').map((t) => t.expectedOutput)).toEqual(['16', '100']);
  });

  it('rejects a wrong reference solution and keeps old tests untouched', async () => {
    tests.push({ id: 'old-1', problemId: 'p-1', order: 0, kind: 'manual', input: '5', expectedOutput: '10' });
    const res = await service.generateAndValidateHiddenTests('admin-1', 'p-1', {
      referenceSolution: 'WRONG_REF',
      generatorType: 'single_int',
      params: { minVal: 1, maxVal: 20 },
      count: 3,
      seed: 7,
    });

    expect(res.status).toBe('failed');
    expect(res.stage).toBe('examples');
    expect(res.error).toContain('Example 1 disagrees');
    expect(problems.get('p-1')?.validationStatus).toBe('failed');
    expect(tests).toHaveLength(1);
    expect(tests[0].id).toBe('old-1');
  });

  it('rejects when brute-force disagrees on a small input', async () => {
    const res = await service.generateAndValidateHiddenTests('admin-1', 'p-1', {
      referenceSolution: 'REF_DOUBLE',
      bruteForceSolution: 'WRONG_BRUTE',
      generatorType: 'single_int',
      params: { minVal: 1, maxVal: 30 },
      count: 4,
      seed: 3,
    });

    expect(res.status).toBe('failed');
    expect(res.stage).toBe('brute_force');
    expect(res.error).toContain('disagree');
    expect(problems.get('p-1')?.validationStatus).toBe('failed');
    expect(tests).toHaveLength(0);
  });

  it('reports Time Limit Exceeded clearly without modifying tests', async () => {
    const res = await service.generateAndValidateHiddenTests('admin-1', 'p-1', {
      referenceSolution: 'TIMEOUT',
      generatorType: 'single_int',
      params: { minVal: 1, maxVal: 20 },
      count: 3,
      seed: 1,
    });

    expect(res.status).toBe('failed');
    expect(res.error).toContain('TLE');
    expect(tests).toHaveLength(0);
  });

  it('preserves manual tests in replace mode with keepManual=true and appends cleanly', async () => {
    await service.addHiddenTest('admin-1', 'p-1', { input: '9', expectedOutput: '18' });
    expect(tests[0].kind).toBe('manual');

    await service.saveGeneratedHiddenTests('admin-1', 'p-1', {
      referenceSolution: 'REF_DOUBLE',
      inputs: [{ input: '10', kind: 'edge' }, { input: '11', kind: 'large' }],
      mode: 'append',
    });
    expect(tests).toHaveLength(3);

    await service.saveGeneratedHiddenTests('admin-1', 'p-1', {
      referenceSolution: 'REF_DOUBLE',
      inputs: [{ input: '12', kind: 'edge' }],
      mode: 'replace',
      keepManual: true,
    });
    expect(tests.map((t) => ({ kind: t.kind, input: t.input, expectedOutput: t.expectedOutput }))).toEqual([
      { kind: 'manual', input: '9', expectedOutput: '18' },
      { kind: 'edge', input: '12', expectedOutput: '24' },
    ]);
  });

  it('recomputes expected outputs server-side and ignores forged browser fields', async () => {
    const forgedPayload: any = {
      referenceSolution: 'REF_DOUBLE',
      inputs: [{ input: '15', kind: 'edge', expectedOutput: '999999' }],
      mode: 'replace',
    };
    await service.saveGeneratedHiddenTests('admin-1', 'p-1', forgedPayload);
    expect(tests[0].expectedOutput).toBe('30');
  });

  it('locks generation when problem is published or already has student attempts', async () => {
    problems.set('p-1', makeProblem('p-1', { status: 'PUBLISHED' }));
    await expect(
      service.generateAndValidateHiddenTests('admin-1', 'p-1', {
        referenceSolution: 'REF_DOUBLE',
        generatorType: 'custom',
        customInputs: ['5'],
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    problems.set('p-1', makeProblem('p-1', { status: 'DRAFT' }));
    attemptCounts.set('p-1', 1);
    await expect(
      service.saveGeneratedHiddenTests('admin-1', 'p-1', {
        referenceSolution: 'REF_DOUBLE',
        inputs: [{ input: '5', kind: 'edge' }],
        mode: 'replace',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('enforces max 30 hidden tests across kept + new tests', async () => {
    for (let i = 0; i < 28; i++) {
      tests.push({ id: `m-${i}`, problemId: 'p-1', order: i, kind: 'manual', input: String(100 + i), expectedOutput: String((100 + i) * 2) });
    }
    await expect(
      service.saveGeneratedHiddenTests('admin-1', 'p-1', {
        referenceSolution: 'REF_DOUBLE',
        inputs: [
          { input: '201', kind: 'edge' },
          { input: '202', kind: 'edge' },
          { input: '203', kind: 'edge' },
        ],
        mode: 'append',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tests).toHaveLength(28);
  });

  it('returns accurate status badges in listForAdmin and never leaks solutions to students', async () => {
    await service.addHiddenTest('admin-1', 'p-2', { input: '4', expectedOutput: '16' });
    await service.saveGeneratedHiddenTests('admin-1', 'p-1', {
      referenceSolution: 'SECRET_REF',
      bruteForceSolution: 'SECRET_BRUTE',
      inputs: [{ input: '7', kind: 'edge' }],
      mode: 'replace',
    });
    problems.set('p-3', makeProblem('p-3', { validationStatus: 'failed', validationError: 'bad ref' }));

    const adminList = await service.listForAdmin();
    const byId = new Map(adminList.map((p: any) => [p.id, p]));
    expect(byId.get('p-1')).toMatchObject({ hiddenTestStatus: 'validated', hiddenTestCount: 1 });
    expect(byId.get('p-2')).toMatchObject({ hiddenTestStatus: 'manual', hiddenTestCount: 1, manualTestCount: 1 });
    expect(byId.get('p-3')).toMatchObject({ hiddenTestStatus: 'failed', hiddenTestCount: 0 });
    expect(byId.get('p-4')).toMatchObject({ hiddenTestStatus: 'none', hiddenTestCount: 0 });

    problems.set('p-1', { ...problems.get('p-1')!, status: 'PUBLISHED' });
    const studentView = JSON.stringify(await service.getPublished('student-1', 'p-1'));
    expect(studentView).not.toContain('SECRET_REF');
    expect(studentView).not.toContain('SECRET_BRUTE');
    expect(studentView).not.toContain('validationStatus');
    expect(studentView).not.toContain('validationError');
  });
});

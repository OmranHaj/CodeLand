import { describe, it, expect, vi, beforeEach } from 'vitest';
import { JudgeService } from './judge.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { LearningService } from '../learning/learning.service.js';

describe('JudgeService.submitChallenge XP', () => {
  let service: JudgeService;
  let prisma: any;
  let learning: { completeLesson: ReturnType<typeof vi.fn> };

  const challenge = {
    id: 'ch-1',
    levelId: 'level-uuid', slug: 'ch-slug', status: 'published', level: {slug:'cpp-syntax-core', status:'published'},
    xp: 80,
    language: 'cpp',
    timeLimit: 1,
    memoryLimit: 128,
    testCases: [{ order: 0, input: '2 3', expectedOutput: '5' }],
  };

  beforeEach(() => {
    prisma = {
      $executeRaw: vi.fn().mockResolvedValue(0),
      challenge: { findUnique: vi.fn().mockResolvedValue(challenge) },
      codeSubmission: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockImplementation(async ({ data }: any) => ({ id: 'sub-1', createdAt: new Date(), ...data })),
      },
      user: { update: vi.fn(), findFirst: vi.fn() },
      learningProgress: { findUnique: vi.fn(), upsert: vi.fn() },
    };
    prisma.$transaction = vi.fn(async (work: (tx: any) => Promise<unknown>) => work(prisma));
    learning = { completeLesson: vi.fn().mockResolvedValue({ xpEarned: 80 }) };

    service = new JudgeService(prisma as PrismaService, learning as unknown as LearningService);
  });

  const accept = () =>
    vi.spyOn(service, 'executeCode').mockResolvedValue({
      status: 'SUCCESS',
      stdout: '5\n',
      stderr: '',
      compileError: null,
      executionTime: '0.01s',
      engine: 'judge0',
    } as any);

  it('awards the challenge XP to the signed-in student on the first accepted submission', async () => {
    accept();
    const res = await service.submitChallenge('student-1', 'ch-1', { code: 'x', language: 'cpp' } as any);

    expect(res.status).toBe('ACCEPTED');
    expect(res.xpEarned).toBe(80);
    expect(learning.completeLesson).toHaveBeenCalledWith('student-1','cpp-syntax-core','ch-slug','challenge');
    expect(prisma.codeSubmission.create).toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('gives no XP when the student already has an accepted submission', async () => {
    accept();
    learning.completeLesson.mockResolvedValue({xpEarned:0});

    const res = await service.submitChallenge('student-1', 'ch-1', { code: 'x', language: 'cpp' } as any);

    expect(res.status).toBe('ACCEPTED');
    expect(res.xpEarned).toBe(0);
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(learning.completeLesson).toHaveBeenCalledTimes(1);
    // The submission itself is still saved.
    expect(prisma.codeSubmission.create).toHaveBeenCalled();
  });

  it('gives no XP for a wrong answer', async () => {
    vi.spyOn(service, 'executeCode').mockResolvedValue({
      status: 'SUCCESS',
      stdout: '6\n',
      stderr: '',
      compileError: null,
      executionTime: '0.01s',
      engine: 'judge0',
    } as any);

    const res = await service.submitChallenge('student-1', 'ch-1', { code: 'x', language: 'cpp' } as any);

    expect(res.status).toBe('WRONG_ANSWER');
    expect(res.xpEarned).toBe(0);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('gives no XP for a challenge without test cases (nothing verified the answer)', async () => {
    accept();
    prisma.challenge.findUnique.mockResolvedValue({ ...challenge, testCases: [] });

    await expect(service.submitChallenge('student-1','ch-1',{code:'int main(){}',language:'cpp'} as any)).rejects.toThrow('No test cases');
    expect(learning.completeLesson).not.toHaveBeenCalled();
    expect(prisma.codeSubmission.create).not.toHaveBeenCalled();
  });

  it('uses the trusted original curriculum, not client problem text, and stores the result', async () => {
    prisma.level = {findUnique:vi.fn().mockResolvedValue({status:'published', lessons:[{slug:'html-intro',blocks:[]}],challenges:[]})};
    prisma.curriculumAttempt = {create:vi.fn().mockResolvedValue({id:'attempt'})};
    const ai = vi.spyOn(service,'evaluateAiSubmission').mockResolvedValue({verdict:'Wrong Answer',failed_scenario:'incorrect',feedback_ar:'راجع الحل'});
    const result = await service.evaluateCurriculumSubmission('student-1',{levelId:'html-foundations',lessonId:'html-intro',studentCode:'<p>Wrong</p>',problemText:'client text'});
    expect(result.verdict).toBe('Wrong Answer');
    expect(ai).toHaveBeenCalledWith(expect.objectContaining({problemText:expect.stringContaining('My First Website')}));
    expect(ai.mock.calls[0][0].problemText).not.toContain('client text');
    expect(prisma.curriculumAttempt.create).toHaveBeenCalledWith({data:expect.objectContaining({userId:'student-1',levelSlug:'html-foundations',unitSlug:'html-intro',verdict:'Wrong Answer'})});
    expect(learning.completeLesson).not.toHaveBeenCalled();
  });

  it('keeps new builder lessons on the existing AI flow', async () => {
    const ai = vi.spyOn(service,'evaluateAiSubmission').mockResolvedValue({verdict:'Accepted',failed_scenario:'None',feedback_ar:'نجح'});
    const dto={levelId:'algo-graphs',lessonId:'new-custom-lesson',studentCode:'x',problemText:'admin content'};
    await service.evaluateCurriculumSubmission('student-1',dto);
    expect(ai).toHaveBeenCalledWith(dto);
  });

  it('never looks up a fallback student to credit', async () => {
    accept();
    await service.submitChallenge('student-1', 'ch-1', { code: 'x', language: 'cpp' } as any);
    expect(prisma.user.findFirst).not.toHaveBeenCalled();
  });

  it('keeps the execution verdict and attaches bilingual Gemini feedback for accepted algorithm lessons', async () => {
    prisma.level = {
      findUnique: vi.fn().mockResolvedValue({
        status: 'published',
        lessons: [{ slug: 'arr-traversal', blocks: [] }],
        challenges: [],
      }),
    };
    prisma.curriculumAttempt = { create: vi.fn().mockResolvedValue({ id: 'a1' }) };
    vi.spyOn(service, 'executeBatch').mockImplementation(async (code) => {
      const marker = code.match(/std::cout << "([a-f0-9-]+)"/)?.[1] || '';
      return [0, 1, 2].map(() => ({
        status: 'SUCCESS',
        stdout: '1' + marker,
        stderr: '',
        compileError: null,
        executionTime: '0.01s',
        engine: 'judge0',
      }));
    });
    const ai = vi.spyOn(service, 'evaluateAiSubmission').mockResolvedValue({
      verdict: 'Wrong Answer',
      failed_scenario: 'AI disagrees',
      feedback_en: 'Direct O(1) indexing looks great.',
      feedback_ar: 'الوصول المباشر ممتاز ومطابق للمطلوب.',
    });

    const result = await service.evaluateCurriculumSubmission('student-1', {
      levelId: 'algo-arrays',
      lessonId: 'arr-traversal',
      studentCode: 'int accessLocker(const std::vector<int>& lockers, int index) { return lockers[index]; }',
      problemText: 'client text',
    });

    expect(result.verdict).toBe('Accepted');
    expect(result.feedback_en).toBe('Direct O(1) indexing looks great.');
    expect(result.feedback_ar).toBe('الوصول المباشر ممتاز ومطابق للمطلوب.');
    expect(ai).toHaveBeenCalledWith(
      expect.objectContaining({
        problemText: expect.stringContaining('AUTHORITATIVE JUDGE VERDICT: Accepted'),
      }),
    );
  });

  it('runs hidden tests via executeBatch for authored C++ lessons without leaking hidden values', async () => {
    prisma.level = {
      findUnique: vi.fn().mockResolvedValue({
        status: 'published',
        lessons: [
          {
            slug: 'custom-adder',
            title: 'Custom Adder',
            description: 'Print a + b',
            blocks: [
              { id: 'lesson-builder', type: 'lesson-builder', version: 1 },
              {
                id: 'task-1',
                type: 'coding-task',
                language: 'cpp',
                content: 'Read two integers and print their sum.',
                starterCode: 'int main(){}',
                referenceCode: 'int main(){}',
              },
            ],
            testCases: [
              { order: 0, input: 'SECRET_10 20', expectedOutput: 'SECRET_30' },
              { order: 1, input: 'SECRET_3 4', expectedOutput: 'SECRET_7' },
            ],
          },
        ],
        challenges: [],
      }),
    };
    prisma.curriculumAttempt = { create: vi.fn().mockResolvedValue({ id: 'att-1' }) };
    const batch = vi.spyOn(service, 'executeBatch').mockResolvedValue([
      { status: 'SUCCESS', stdout: 'SECRET_30\n', stderr: '', compileError: null, executionTime: '0.01s', engine: 'judge0' },
      { status: 'SUCCESS', stdout: '999\n', stderr: '', compileError: null, executionTime: '0.01s', engine: 'judge0' },
    ] as any);
    const ai = vi.spyOn(service, 'evaluateAiSubmission').mockResolvedValue({
      verdict: 'Accepted',
      failed_scenario: 'AI disagrees',
      feedback_en: 'Check edge cases.',
      feedback_ar: 'راجع الحالات الحدية.',
    });

    const result = await service.evaluateCurriculumSubmission('student-1', {
      levelId: 'cpp-syntax-core',
      lessonId: 'custom-adder',
      studentCode: 'int main() { return 0; }',
      problemText: 'client text',
    });

    expect(batch).toHaveBeenCalledWith('int main() { return 0; }', 'cpp', ['SECRET_10 20', 'SECRET_3 4'], undefined, undefined);
    expect(result.verdict).toBe('Wrong Answer');
    expect(result.failed_scenario).toBe('Passed 1/2 server tests (failed hidden test 2)');
    expect(result.failed_scenario).not.toContain('SECRET_');
    expect(ai.mock.calls[0][0].problemText).not.toContain('SECRET_');
    expect(prisma.curriculumAttempt.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ method: 'execution-tests', verdict: 'Wrong Answer', unitType: 'lesson' }),
      }),
    );
  });

  it('passes hidden tests server-side to Gemini for authored HTML lessons', async () => {
    prisma.level = {
      findUnique: vi.fn().mockResolvedValue({
        status: 'published',
        lessons: [
          {
            slug: 'custom-html',
            title: 'Semantic Card',
            description: 'Build a semantic card',
            blocks: [
              { id: 'lesson-builder', type: 'lesson-builder', version: 1 },
              {
                id: 'task-1',
                type: 'coding-task',
                language: 'html',
                content: 'Add an article with an h2 heading.',
                starterCode: '<div></div>',
                referenceCode: '<article><h2>Title</h2></article>',
              },
            ],
            testCases: [
              { order: 0, input: 'Semantic check', expectedOutput: 'Must use <article> wrapping <h2>' },
            ],
          },
        ],
        challenges: [],
      }),
    };
    prisma.curriculumAttempt = { create: vi.fn().mockResolvedValue({ id: 'att-2' }) };
    const ai = vi.spyOn(service, 'evaluateAiSubmission').mockResolvedValue({
      verdict: 'Wrong Answer',
      failed_scenario: 'Hidden test 1',
      feedback_en: 'Use semantic HTML tags.',
      feedback_ar: 'استخدم وسوم HTML دلالية.',
    });

    const result = await service.evaluateCurriculumSubmission('student-1', {
      levelId: 'html-foundations',
      lessonId: 'custom-html',
      studentCode: '<div>Hello</div>',
      problemText: 'client text',
    });

    expect(result.method).toBe('ai-hidden-tests');
    expect(result.verdict).toBe('Wrong Answer');
    expect(ai.mock.calls[0][0].problemText).toContain('HIDDEN SERVER-SIDE TEST CASES');
    expect(ai.mock.calls[0][0].problemText).toContain('Must use <article> wrapping <h2>');
    expect(ai.mock.calls[0][0].problemText).not.toContain('client text');
    expect(prisma.curriculumAttempt.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ method: 'ai-hidden-tests', verdict: 'Wrong Answer', unitType: 'lesson' }),
      }),
    );
  });

  it('executes Python and JavaScript algorithm submissions in the selected language and forwards language to Gemini', async () => {
    prisma.level = {
      findUnique: vi.fn().mockResolvedValue({
        status: 'published',
        lessons: [{ slug: 'arr-traversal', blocks: [] }],
        challenges: [],
      }),
    };
    prisma.curriculumAttempt = { create: vi.fn().mockResolvedValue({ id: 'att-py' }) };
    const batch = vi.spyOn(service, 'executeBatch').mockImplementation(async (code) => {
      const marker = code.match(/\+ "([a-f0-9-]+)"/)?.[1] || code.match(/\+ '([a-f0-9-]+)'/)?.[1] || '';
      return [0, 1, 2].map(() => ({
        status: 'SUCCESS',
        stdout: '1' + marker,
        stderr: '',
        compileError: null,
        executionTime: '0.01s',
        engine: 'judge0',
      }));
    });
    const ai = vi.spyOn(service, 'evaluateAiSubmission').mockResolvedValue({
      verdict: 'Accepted',
      failed_scenario: 'None',
      feedback_en: 'Clean solution in the chosen language.',
      feedback_ar: 'حل صحيح باللغة المختارة.',
    });

    const pyRes = await service.evaluateCurriculumSubmission('student-1', {
      levelId: 'algo-arrays',
      lessonId: 'arr-traversal',
      language: 'python',
      studentCode: 'def accessLocker(lockers, index):\n    return lockers[index]',
      problemText: 'client text',
    });
    expect(pyRes.verdict).toBe('Accepted');
    expect(batch).toHaveBeenLastCalledWith(
      expect.stringContaining('def accessLocker'),
      'python',
      ['0', '1', '2'],
      undefined,
      undefined,
    );
    expect(ai).toHaveBeenLastCalledWith(
      expect.objectContaining({
        language: 'python',
        problemText: expect.stringContaining('Selected programming language: Python'),
      }),
    );

    const jsRes = await service.evaluateCurriculumSubmission('student-1', {
      levelId: 'algo-arrays',
      lessonId: 'arr-traversal',
      language: 'javascript',
      studentCode: 'function accessLocker(lockers, index) { return lockers[index]; }',
      problemText: 'client text',
    });
    expect(jsRes.verdict).toBe('Accepted');
    expect(batch).toHaveBeenLastCalledWith(
      expect.stringContaining('function accessLocker'),
      'javascript',
      ['0', '1', '2'],
      undefined,
      undefined,
    );
    expect(ai).toHaveBeenLastCalledWith(
      expect.objectContaining({
        language: 'javascript',
        problemText: expect.stringContaining('Selected programming language: JavaScript'),
      }),
    );
  });

  it('executes authored algorithm lessons in the selected language before Gemini review', async () => {
    prisma.level = {
      findUnique: vi.fn().mockResolvedValue({
        status: 'published',
        lessons: [
          {
            slug: 'bfs-3d-rescue-mission',
            title: 'BFS Rescue',
            description: 'Print shortest steps',
            blocks: [
              { id: 'lesson-builder', type: 'lesson-builder', version: 1 },
              {
                id: 't1',
                type: 'coding-task',
                language: 'cpp',
                content: 'Print 3',
                starterCode: 'int main(){}',
                referenceCode: 'int main(){}',
              },
            ],
            testCases: [],
          },
        ],
        challenges: [],
      }),
    };
    prisma.curriculumAttempt = { create: vi.fn().mockResolvedValue({ id: 'att-auth' }) };
    const exec = vi.spyOn(service, 'executeCode').mockResolvedValue({
      status: 'COMPILATION_ERROR',
      stdout: '',
      stderr: '',
      compileError: 'SyntaxError: invalid syntax',
      executionTime: '0.02s',
      engine: 'judge0',
    } as any);
    const ai = vi.spyOn(service, 'evaluateAiSubmission').mockResolvedValue({
      verdict: 'Accepted',
      failed_scenario: 'override attempt',
      feedback_en: 'Write valid Python instead of C++.',
      feedback_ar: 'اكتب كود بايثون صحيح بدل C++.',
    });

    const res = await service.evaluateCurriculumSubmission('student-1', {
      levelId: 'algo-graphs',
      lessonId: 'bfs-3d-rescue-mission',
      language: 'python',
      studentCode: '#include <iostream>\nint main(){}',
      problemText: 'client text',
    });

    expect(exec).toHaveBeenCalledWith('#include <iostream>\nint main(){}', 'python', '');
    expect(res.verdict).toBe('Compilation Error');
    expect(res.feedback_en).toBe('Write valid Python instead of C++.');
    expect(ai).toHaveBeenCalledWith(expect.objectContaining({ language: 'python' }));
  });
});

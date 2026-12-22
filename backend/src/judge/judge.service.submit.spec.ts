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
});

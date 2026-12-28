import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { LearningService } from './learning.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

describe('LearningService lesson hidden tests', () => {
  let service: LearningService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      level: {
        findUnique: vi.fn(),
        findFirst: vi.fn().mockResolvedValue({ id: 'lvl-1', slug: 'cpp-syntax-core' }),
      },
      lesson: {
        count: vi.fn().mockResolvedValue(2),
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      lessonTestCase: {
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
        createMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      track: {
        findMany: vi.fn(),
      },
      curriculumAttempt: {
        findFirst: vi.fn(),
      },
      learningProgress: {
        findUnique: vi.fn().mockResolvedValue(null),
        upsert: vi.fn().mockResolvedValue({ id: 'prog-1' }),
      },
      user: {
        update: vi.fn().mockResolvedValue({}),
        findUnique: vi.fn().mockResolvedValue({ streakDays: 1, lastStreakAt: null, lastActiveAt: null }),
      },
      dailyActivity: {
        upsert: vi.fn().mockResolvedValue({}),
      },
      achievement: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
      $executeRaw: vi.fn().mockResolvedValue(0),
    };
    prisma.$transaction = vi.fn(async (work: (tx: any) => Promise<unknown>) => work(prisma));
    service = new LearningService(prisma as PrismaService);
  });

  it('creates a lesson with ordered hidden tests and returns them to the admin', async () => {
    prisma.lesson.create.mockImplementation(async ({ data }: any) => ({
      id: 'les-1',
      ...data,
      testCases: (data.testCases?.create || []).map((tc: any, idx: number) => ({ id: `tc-${idx}`, ...tc })),
    }));

    const created = await service.createLesson('cpp-syntax-core', {
      title: 'Sum Two Numbers',
      blocks: [
        { id: 'lesson-builder', type: 'lesson-builder', version: 1 },
        { id: 'b1', type: 'text', content: 'Add two integers.' },
      ],
      hiddenTests: [
        { input: '2 3', expectedOutput: '5' },
        { input: '', expectedOutput: '0' },
      ],
    });

    expect(prisma.lesson.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          testCases: {
            create: [
              { order: 0, input: '2 3', expectedOutput: '5' },
              { order: 1, input: '', expectedOutput: '0' },
            ],
          },
        }),
      }),
    );
    expect(created.hiddenTests).toEqual([
      { id: 'tc-0', order: 0, input: '2 3', expectedOutput: '5' },
      { id: 'tc-1', order: 1, input: '', expectedOutput: '0' },
    ]);
  });

  it('rejects duplicate, empty expectedOutput, and over-limit hidden tests', async () => {
    await expect(
      service.createLesson('cpp-syntax-core', {
        title: 'Bad',
        hiddenTests: [{ input: '1', expectedOutput: '  ' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.createLesson('cpp-syntax-core', {
        title: 'Dup',
        hiddenTests: [
          { input: '1', expectedOutput: '2' },
          { input: '1 ', expectedOutput: '2\r\n' },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.createLesson('cpp-syntax-core', {
        title: 'Too many',
        hiddenTests: Array.from({ length: 31 }, (_, i) => ({
          input: String(i),
          expectedOutput: String(i),
        })),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('replaces and clears hidden tests on updateLesson without leaking testCases', async () => {
    prisma.lesson.findUnique
      .mockResolvedValueOnce({ id: '11111111-1111-1111-1111-111111111111', blocks: [] })
      .mockResolvedValueOnce({
        id: '11111111-1111-1111-1111-111111111111',
        title: 'Updated',
        blocks: [],
        testCases: [],
      });
    prisma.lesson.update.mockResolvedValue({ id: '11111111-1111-1111-1111-111111111111' });

    const res = await service.updateLesson('11111111-1111-1111-1111-111111111111', {
      title: 'Updated',
      hiddenTests: [],
    });

    expect(prisma.lessonTestCase.deleteMany).toHaveBeenCalledWith({
      where: { lessonId: '11111111-1111-1111-1111-111111111111' },
    });
    expect(prisma.lessonTestCase.createMany).not.toHaveBeenCalled();
    expect(res.hiddenTests).toEqual([]);
    expect((res as any).testCases).toBeUndefined();
  });

  it('does not include hidden tests in student getLevelContent', async () => {
    prisma.level.findUnique.mockResolvedValue({
      slug: 'html-foundations',
      title: 'HTML',
      subtitle: '',
      description: '',
      version: 1,
      status: 'published',
      accent: '#fff',
      estimatedMinutes: 30,
      lessons: [
        {
          slug: 'custom-html',
          order: 1,
          title: 'Custom',
          subtitle: '',
          description: '',
          difficulty: 'beginner',
          xp: 50,
          estimatedMinutes: 10,
          status: 'published',
          blocks: [],
          testCases: [{ id: 'secret', input: 'x', expectedOutput: 'y', order: 0 }],
        },
      ],
      challenges: [],
    });

    const content = await service.getLevelContent('html-foundations');
    expect(content.lessons[0]).not.toHaveProperty('hiddenTests');
    expect(content.lessons[0]).not.toHaveProperty('testCases');
  });

  it('requires an accepted attempt before completing an authored coding-task lesson with hidden tests', async () => {
    prisma.level.findUnique.mockResolvedValue({
      slug: 'cpp-syntax-core',
      status: 'published',
      track: { slug: 'cpp' },
      lessons: [
        {
          slug: 'custom-sum',
          xp: 50,
          blocks: [
            { id: 'lesson-builder', type: 'lesson-builder', version: 1 },
            { id: 't1', type: 'coding-task', language: 'cpp', content: 'Add', starterCode: 'a', referenceCode: 'b' },
          ],
          testCases: [{ id: 'tc-1' }],
        },
      ],
      challenges: [],
    });
    prisma.curriculumAttempt.findFirst.mockResolvedValue(null);

    await expect(
      service.completeLesson('student-1', 'cpp-syntax-core', 'custom-sum', 'lesson'),
    ).rejects.toThrow('Pass the lesson hidden tests');
  });
});

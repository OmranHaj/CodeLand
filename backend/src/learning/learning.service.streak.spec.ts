import { describe, it, expect, vi, beforeEach } from 'vitest';
import { LearningService } from './learning.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

describe('LearningService Streak Tracking', () => {
  let learningService: LearningService;
  let mockPrisma: any;

  beforeEach(() => {
    mockPrisma = {
      user: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      dailyActivity: {
        upsert: vi.fn(),
      },
      achievement: {
        findUnique: vi.fn(),
      },
      userAchievement: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
      learningProgress: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        upsert: vi.fn(),
      },
      challengeSubmission: {
        findFirst: vi.fn(),
        create: vi.fn(),
        findMany: vi.fn(),
      },
      projectSubmission: {
        findFirst: vi.fn(),
        create: vi.fn(),
      },
      level: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    };

    learningService = new LearningService(mockPrisma as unknown as PrismaService);
    // Mock checkAndAwardMilestones to avoid deep dependency calls
    vi.spyOn(learningService, 'checkAndAwardMilestones').mockResolvedValue([]);
  });

  it('starts streak at 1 on first activity ever', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'student-1',
      streakDays: 0,
      lastStreakAt: null,
      lastActiveAt: new Date('2026-10-01T00:00:00Z'),
    });
    mockPrisma.user.update.mockResolvedValue({});
    mockPrisma.dailyActivity.upsert.mockResolvedValue({});

    const res = await learningService.recordActivityAndStreak('student-1', {
      isLesson: true,
      xpEarned: 25,
    });

    expect(res.streakDays).toBe(1);
    expect(res.incremented).toBe(true);
    expect(mockPrisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'student-1' },
        data: expect.objectContaining({
          streakDays: 1,
        }),
      }),
    );
  });

  it('keeps streak at 1 without double-incrementing when solving another activity on the same day', async () => {
    const today = new Date();
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'student-1',
      streakDays: 1,
      lastStreakAt: today,
      lastActiveAt: today,
    });
    mockPrisma.user.update.mockResolvedValue({});
    mockPrisma.dailyActivity.upsert.mockResolvedValue({});

    const res = await learningService.recordActivityAndStreak('student-1', {
      isChallenge: true,
      xpEarned: 50,
    });

    expect(res.streakDays).toBe(1);
    expect(res.incremented).toBe(false);
  });

  it('increments streak to 2 when activity is solved on consecutive day (yesterday)', async () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);

    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'student-1',
      streakDays: 1,
      lastStreakAt: yesterday,
      lastActiveAt: yesterday,
    });
    mockPrisma.user.update.mockResolvedValue({});
    mockPrisma.dailyActivity.upsert.mockResolvedValue({});

    const res = await learningService.recordActivityAndStreak('student-1', {
      isLesson: true,
      xpEarned: 25,
    });

    expect(res.streakDays).toBe(2);
    expect(res.incremented).toBe(true);
    expect(mockPrisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'student-1' },
        data: expect.objectContaining({
          streakDays: 2,
        }),
      }),
    );
  });

  it('restarts streak at 1 if a full day was skipped (2 or more days ago)', async () => {
    const threeDaysAgo = new Date();
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'student-1',
      streakDays: 5,
      lastStreakAt: threeDaysAgo,
      lastActiveAt: threeDaysAgo,
    });
    mockPrisma.user.update.mockResolvedValue({});
    mockPrisma.dailyActivity.upsert.mockResolvedValue({});

    const res = await learningService.recordActivityAndStreak('student-1', {
      isLesson: true,
      xpEarned: 25,
    });

    expect(res.streakDays).toBe(1);
    expect(res.isRestart).toBe(true);
    expect(mockPrisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'student-1' },
        data: expect.objectContaining({
          streakDays: 1,
        }),
      }),
    );
  });

  it('getStudentProgress resets streak to 0 if a day was skipped without activity', async () => {
    const twoDaysAgo = new Date();
    twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);

    mockPrisma.learningProgress.findMany.mockResolvedValue([]);
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'student-1',
      name: 'Adam',
      email: 'adam@test.com',
      totalXp: 500,
      streakDays: 7,
      lastStreakAt: twoDaysAgo,
      lastActiveAt: twoDaysAgo,
      UserProfile: { dailyGoal: 3, avatarTheme: 'violet' },
    });
    mockPrisma.user.update.mockResolvedValue({});

    const res = await learningService.getStudentProgress('student-1');

    expect(res.user?.streakDays).toBe(0);
    expect(mockPrisma.user.update).toHaveBeenCalledWith({
      where: { id: 'student-1' },
      data: { streakDays: 0 },
    });
  });

  it('getStudentProgress preserves streak if last activity was yesterday', async () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);

    mockPrisma.learningProgress.findMany.mockResolvedValue([]);
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'student-1',
      name: 'Adam',
      email: 'adam@test.com',
      totalXp: 500,
      streakDays: 4,
      lastStreakAt: yesterday,
      lastActiveAt: yesterday,
      UserProfile: { dailyGoal: 3, avatarTheme: 'violet' },
    });

    const res = await learningService.getStudentProgress('student-1');

    expect(res.user?.streakDays).toBe(4);
    expect(mockPrisma.user.update).not.toHaveBeenCalled();
  });

  it('getStudentProgress counts the practice-arena challenges the student passed', async () => {
    mockPrisma.learningProgress.findMany.mockResolvedValue([]);
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'student-1',
      name: 'Adam',
      email: 'adam@test.com',
      totalXp: 50,
      streakDays: 0,
      lastStreakAt: null,
      lastActiveAt: new Date(),
      UserProfile: null,
    });
    mockPrisma.challengeSubmission.findMany.mockResolvedValue([{ challengeId: '1' }, { challengeId: '4' }]);

    const res = await learningService.getStudentProgress('student-1');

    expect(res.practiceChallengesPassed).toBe(2);
    expect(mockPrisma.challengeSubmission.findMany).toHaveBeenCalledWith({
      where: { userId: 'student-1', passed: true },
      distinct: ['challengeId'],
      select: { challengeId: true },
    });
  });

  it('getStudentProgress gives each track the % of its published units completed', async () => {
    mockPrisma.learningProgress.findMany.mockResolvedValue([
      { levelId: 'html-foundations', completedLessonIds: ['html-intro', 'html-elements'], completedChallengeIds: ['ch-1'], lastAccessedAt: new Date() },
    ]);
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'student-1',
      name: 'Adam',
      email: 'adam@test.com',
      totalXp: 50,
      streakDays: 0,
      lastStreakAt: null,
      lastActiveAt: new Date(),
      UserProfile: null,
    });
    mockPrisma.challengeSubmission.findMany.mockResolvedValue([]);
    const web = { slug: 'web-creator', title: 'Web Creator', themeColor: null, order: 1 };
    mockPrisma.level.findMany.mockResolvedValue([
      { slug: 'html-foundations', title: 'HTML', order: 1, track: web, lessons: [{ slug: 'html-intro' }, { slug: 'html-elements' }], challenges: [{ id: 'ch-1', slug: null }] },
      { slug: 'css-styling', title: 'CSS', order: 2, track: web, lessons: [{ slug: 'css-intro' }], challenges: [] },
      { slug: 'cpp-syntax-core', title: 'Syntax', order: 1, track: { slug: 'cpp-developer', title: 'C++ Developer', themeColor: null, order: 2 }, lessons: [{ slug: 'cpp-1' }], challenges: [] },
    ]);

    const res = await learningService.getStudentProgress('student-1');

    expect(res.trackProgress).toEqual([
      { id: 'web-creator', title: 'Web Creator', percent: 75 },
      { id: 'cpp-developer', title: 'C++ Developer', percent: 0 },
    ]);
  });
});

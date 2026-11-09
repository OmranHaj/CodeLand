import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { computeEffectiveStreak } from '../learning/streak.util.js';
import { loadLevelCatalog } from '../learning/level-catalog.js';
import { buildStudentInsights, WINDOW_DAYS } from './student-insights.util.js';

@Injectable()
export class OrganizationDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Retrieves all students linked to an organization, with dashboard figures computed from
   * their real activity, progress, challenge results and achievements.
   */
  async getStudents(organizationId: string) {
    const now = new Date();
    // Two windows: the last 30 days, plus the 30 before them for the month-over-month trend.
    const since = new Date(now);
    since.setDate(since.getDate() - WINDOW_DAYS * 2);
    since.setHours(0, 0, 0, 0);
    const badgesSince = new Date(now);
    badgesSince.setDate(badgesSince.getDate() - WINDOW_DAYS);

    const [students, catalog] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          organizationId,
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          organizationCode: true,
          organizationId: true,
          totalXp: true,
          streakDays: true,
          lastStreakAt: true,
          lastActiveAt: true,
          createdAt: true,
          UserProfile: {
            select: {
              avatarTheme: true,
              dailyGoal: true,
              weeklyGoalHours: true,
              soundEffects: true,
              reducedMotion: true,
              fontSize: true,
            },
          },
          dailyActivities: {
            where: { date: { gte: since } },
            orderBy: { date: 'asc' },
          },
          LearningProgress: {
            select: {
              trackId: true,
              levelId: true,
              status: true,
              progressPercent: true,
              xp: true,
              completedLessonIds: true,
              completedChallengeIds: true,
              lastAccessedAt: true,
            },
          },
          ChallengeSubmission: { select: { challengeId: true, passed: true } },
          UserAchievement: {
            where: { unlockedAt: { gte: badgesSince } },
            orderBy: { unlockedAt: 'desc' },
            select: {
              unlockedAt: true,
              Achievement: { select: { id: true, title: true, description: true, badgeUrl: true } },
            },
          },
          arenaAttempts: { select: { submissionCount: true } },
          _count: { select: { codeSubmissions: true } },
        },
        orderBy: {
          createdAt: 'asc',
        },
      }),
      loadLevelCatalog(this.prisma),
    ]);

    return students.map((student) => {
      const { effectiveStreak, isBroken } = computeEffectiveStreak(
        student.streakDays,
        student.lastStreakAt || student.lastActiveAt,
      );
      if (isBroken && student.streakDays > 0) {
        this.prisma.user.update({
          where: { id: student.id },
          data: { streakDays: 0 },
        }).catch(() => {});
      }
      const actualStreak = isBroken ? 0 : effectiveStreak;

      const insights = buildStudentInsights({
        now,
        firstName: (student.name || 'This student').trim().split(/\s+/)[0],
        streakDays: actualStreak,
        lastActiveAt: student.lastActiveAt,
        activities: student.dailyActivities,
        progress: student.LearningProgress,
        catalog,
        challengeSubmissions: student.ChallengeSubmission,
        codeSubmissionCount:
          student._count.codeSubmissions + student.arenaAttempts.reduce((sum, a) => sum + a.submissionCount, 0),
        recentAchievements: student.UserAchievement.map((ua) => ({ ...ua.Achievement, unlockedAt: ua.unlockedAt })),
      });

      return {
        id: student.id,
        organizationId: student.organizationId,
        fullName: student.name || 'Student Explorer',
        email: student.email,
        role: 'student',
        totalXp: student.totalXp,
        streakDays: actualStreak,
        level: Math.max(1, Math.floor(student.totalXp / 100) + 1),
        rankTitle: this.calculateRankTitle(student.totalXp),
        lastActiveAt: student.lastActiveAt,
        createdAt: student.createdAt,
        avatar: (student.name || 'S').charAt(0).toUpperCase(),
        themeColor: this.mapAvatarColor(student.UserProfile?.avatarTheme),
        weeklyGoalHours: student.UserProfile?.weeklyGoalHours ?? 6,
        ...insights,
      };
    });
  }

  private calculateRankTitle(xp: number): string {
    if (xp >= 1500) return 'Grandmaster Engineer';
    if (xp >= 800) return 'Master Algorithmist';
    if (xp >= 400) return 'Senior Builder';
    if (xp >= 150) return 'Code Pioneer';
    return 'Novice Explorer';
  }

  private mapAvatarColor(theme?: string): string {
    switch (theme) {
      case 'emerald':
      case 'green':
        return '#10b981';
      case 'cyan':
      case 'blue':
        return '#06b6d4';
      case 'amber':
      case 'yellow':
        return '#f59e0b';
      case 'rose':
      case 'pink':
        return '#f43f5e';
      case 'violet':
      case 'purple':
      default:
        return '#8b5cf6';
    }
  }

  /**
   * Sends an encouraging cheer message from an organization to one of its students.
   */
  async sendCheer(organizationId: string, studentId: string, message: string) {
    const trimmedMessage = message.trim();
    if (!trimmedMessage) {
      throw new BadRequestException('Cheer message cannot be empty.');
    }

    const student = await this.prisma.user.findFirst({
      where: {
        id: studentId,
        organizationId,
      },
    });

    if (!student) {
      throw new NotFoundException(
        'Student not found or not part of your organization.',
      );
    }

    const cheer = await this.prisma.organizationCheer.create({
      data: {
        organizationId,
        studentId,
        message: trimmedMessage,
      },
    });

    return {
      success: true,
      cheer,
    };
  }

  /**
   * Retrieves all unread cheer messages for a student.
   */
  async getStudentCheers(studentId: string) {
    const cheers = await this.prisma.organizationCheer.findMany({
      where: {
        studentId,
        readAt: null,
      },
      include: {
        organization: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
      take: 20,
    });

    return cheers.map((c) => ({
      id: c.id,
      organizationId: c.organizationId,
      organizationName: c.organization?.name || 'Your organization',
      message: c.message,
      createdAt: c.createdAt,
      readAt: c.readAt,
    }));
  }

  /**
   * Marks a cheer message as read by the student.
   */
  async markCheerAsRead(studentId: string, cheerId: string) {
    const cheer = await this.prisma.organizationCheer.findFirst({
      where: {
        id: cheerId,
        studentId,
      },
    });

    if (!cheer) {
      throw new NotFoundException('Cheer message not found.');
    }

    const updated = await this.prisma.organizationCheer.update({
      where: { id: cheerId },
      data: {
        readAt: new Date(),
      },
    });

    return {
      success: true,
      cheer: updated,
    };
  }

  /**
   * Updates weekly study goal hours for one of the organization's students.
   */
  async updateStudentGoal(
    organizationId: string,
    studentId: string,
    weeklyGoalHours: number,
  ) {
    const student = await this.prisma.user.findFirst({
      where: {
        id: studentId,
        organizationId,
      },
    });

    if (!student) {
      throw new NotFoundException(
        'Student not found or not part of your organization.',
      );
    }

    const profile = await this.prisma.userProfile.upsert({
      where: { userId: studentId },
      update: {
        weeklyGoalHours: Number(weeklyGoalHours),
        updatedAt: new Date(),
      },
      create: {
        id: randomUUID(),
        userId: studentId,
        weeklyGoalHours: Number(weeklyGoalHours),
        updatedAt: new Date(),
      },
    });

    return {
      success: true,
      studentId,
      weeklyGoalHours: profile.weeklyGoalHours,
    };
  }
}

import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { OrganizationDashboardService } from './organization-dashboard.service.js';
import { Role } from '@prisma/client';
import { SendCheerDto } from './dto/send-cheer.dto.js';
import { UpdateStudentGoalDto } from './dto/update-student-goal.dto.js';

interface RequestWithUser {
  user: {
    id: string;
    email: string;
    name: string | null;
    role: Role;
    organizationCode: string | null;
    organizationId: string | null;
  };
}

/**
 * The organization dashboard: the students who joined the organization (through a join request it
 * accepted), cheer messages to them, and their weekly goals.
 */
@Controller('organization')
@UseGuards(JwtAuthGuard)
export class OrganizationDashboardController {
  constructor(private readonly dashboard: OrganizationDashboardService) {}

  private requireOrganization(req: RequestWithUser, action: string) {
    if (req.user.role !== Role.ORGANIZATION) {
      throw new ForbiddenException(`Only organization accounts can ${action}.`);
    }
  }

  /**
   * Endpoint: GET /organization/students
   * The organization's students with their dashboard figures.
   */
  @Get('students')
  @HttpCode(HttpStatus.OK)
  async getStudents(@Request() req: RequestWithUser) {
    this.requireOrganization(req, 'access this resource');
    const students = await this.dashboard.getStudents(req.user.id);

    return {
      success: true,
      count: students.length,
      students,
    };
  }

  /**
   * Endpoint: POST /organization/cheers
   * Sends an encouraging message to one of the organization's students.
   */
  @Post('cheers')
  @HttpCode(HttpStatus.CREATED)
  async sendCheer(@Request() req: RequestWithUser, @Body() dto: SendCheerDto) {
    this.requireOrganization(req, 'send cheer messages');
    return this.dashboard.sendCheer(req.user.id, dto.studentId, dto.message);
  }

  /**
   * Endpoint: PATCH /organization/students/:studentId/goal
   * Updates the weekly goal hours of one of the organization's students.
   */
  @Patch('students/:studentId/goal')
  @HttpCode(HttpStatus.OK)
  async updateGoal(
    @Request() req: RequestWithUser,
    @Param('studentId') studentId: string,
    @Body() dto: UpdateStudentGoalDto,
  ) {
    this.requireOrganization(req, 'update student goals');
    return this.dashboard.updateStudentGoal(req.user.id, studentId, dto.weeklyGoalHours);
  }
}

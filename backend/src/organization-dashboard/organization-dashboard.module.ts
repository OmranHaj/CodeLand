import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { OrganizationDashboardController } from './organization-dashboard.controller.js';
import { StudentCheerController } from './student-cheer.controller.js';
import { OrganizationDashboardService } from './organization-dashboard.service.js';
import { AuthModule } from '../auth/auth.module.js';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [OrganizationDashboardController, StudentCheerController],
  providers: [OrganizationDashboardService],
  exports: [OrganizationDashboardService],
})
export class OrganizationDashboardModule {}

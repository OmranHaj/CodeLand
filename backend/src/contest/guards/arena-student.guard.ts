import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

/** Admin preview may try a problem: reveal the hint, run and submit (nothing is recorded). */
const ADMIN_PREVIEW_ACTION = /\/problems\/[^/]+\/(hint|run|submit)$/;

/**
 * Student side of the Sunday Arena.
 * - Students (STUDENT) can read problems, reveal hints and submit.
 * - Admins can read everything and try the problems (hint, run, submit) at any time as a
 *   preview: the service records nothing for them (no attempts, XP, standings or medals).
 *   They cannot register, so they never appear among the contenders.
 */
@Injectable()
export class ArenaStudentGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      throw new UnauthorizedException('Authentication required.');
    }

    const role = (user.role || '').toUpperCase();
    if (role === 'STUDENT') {
      return true;
    }

    const isAdmin = role === 'ADMIN' || role === 'SUPERADMIN';
    const path = String(request.originalUrl || request.url || '').split('?')[0];
    if (isAdmin && (request.method === 'GET' || (request.method === 'POST' && ADMIN_PREVIEW_ACTION.test(path)))) {
      return true;
    }

    throw new ForbiddenException('Only students can take part in the Sunday Arena.');
  }
}

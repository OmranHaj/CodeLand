import { describe, it, expect } from 'vitest';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ArenaStudentGuard } from './arena-student.guard.js';

const context = (role: string | null, method: string, url: string) =>
  ({
    switchToHttp: () => ({
      getRequest: () => ({ user: role ? { role } : undefined, method, originalUrl: url }),
    }),
  }) as any;

describe('ArenaStudentGuard', () => {
  const guard = new ArenaStudentGuard();
  const id = '3f1c2b9e-1111-4222-8333-444455556666';

  it('lets students do everything', () => {
    expect(guard.canActivate(context('STUDENT', 'POST', `/arena/contests/${id}/registration`))).toBe(true);
    expect(guard.canActivate(context('STUDENT', 'POST', `/arena/problems/${id}/submit`))).toBe(true);
  });

  it('lets admins read and try a problem (hint, run, submit) as a preview', () => {
    expect(guard.canActivate(context('ADMIN', 'GET', '/arena/problems'))).toBe(true);
    for (const action of ['hint', 'run', 'submit']) {
      expect(guard.canActivate(context('SUPERADMIN', 'POST', `/arena/problems/${id}/${action}?x=1`))).toBe(true);
    }
  });

  it('never lets admins register, so they cannot appear among the contenders', () => {
    expect(() => guard.canActivate(context('ADMIN', 'POST', `/arena/contests/${id}/registration`))).toThrow(ForbiddenException);
    expect(() => guard.canActivate(context('ADMIN', 'DELETE', `/arena/contests/${id}/registration`))).toThrow(ForbiddenException);
  });

  it('refuses other roles and anonymous requests', () => {
    expect(() => guard.canActivate(context('ORGANIZATION', 'GET', '/arena/problems'))).toThrow(ForbiddenException);
    expect(() => guard.canActivate(context(null, 'GET', '/arena/problems'))).toThrow(UnauthorizedException);
  });
});

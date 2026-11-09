import { IsIn, IsNotEmpty } from 'class-validator';

export class UpdateUserRoleDto {
  @IsNotEmpty()
  @IsIn(['STUDENT', 'ORGANIZATION', 'ADMIN', 'SUPER_ADMIN', 'SUPERADMIN'], {
    message: 'Role must be STUDENT, ORGANIZATION, or SUPER_ADMIN (or ADMIN).',
  })
  role!: string;
}

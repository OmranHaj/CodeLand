-- Parents became organizations and children became students.
-- Everything is renamed in place, so no account, link, cheer or join request is lost.

-- Account types
ALTER TYPE "Role" RENAME VALUE 'PARENT' TO 'ORGANIZATION';
ALTER TYPE "Role" RENAME VALUE 'CHILD' TO 'STUDENT';
ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'STUDENT';

-- A student's organization, and the code students use to ask to join an organization
ALTER TABLE "User" RENAME COLUMN "parentCode" TO "organizationCode";
ALTER TABLE "User" RENAME COLUMN "parentId" TO "organizationId";
ALTER INDEX "User_parentCode_key" RENAME TO "User_organizationCode_key";
ALTER INDEX "User_parentId_idx" RENAME TO "User_organizationId_idx";
ALTER TABLE "User" RENAME CONSTRAINT "User_parentId_fkey" TO "User_organizationId_fkey";

-- Encouraging messages from an organization to its students
ALTER TABLE "ParentCheer" RENAME TO "OrganizationCheer";
ALTER TABLE "OrganizationCheer" RENAME COLUMN "parentId" TO "organizationId";
ALTER TABLE "OrganizationCheer" RENAME COLUMN "childId" TO "studentId";
ALTER TABLE "OrganizationCheer" RENAME CONSTRAINT "ParentCheer_pkey" TO "OrganizationCheer_pkey";
ALTER TABLE "OrganizationCheer" RENAME CONSTRAINT "ParentCheer_parentId_fkey" TO "OrganizationCheer_organizationId_fkey";
ALTER TABLE "OrganizationCheer" RENAME CONSTRAINT "ParentCheer_childId_fkey" TO "OrganizationCheer_studentId_fkey";
ALTER INDEX "ParentCheer_parentId_idx" RENAME TO "OrganizationCheer_organizationId_idx";
ALTER INDEX "ParentCheer_childId_readAt_idx" RENAME TO "OrganizationCheer_studentId_readAt_idx";

-- PostgreSQL 18 also names NOT NULL constraints; older versions have none to rename.
DO $$
DECLARE
  pair text[];
BEGIN
  FOREACH pair SLICE 1 IN ARRAY ARRAY[
    ['ParentCheer_id_not_null', 'OrganizationCheer_id_not_null'],
    ['ParentCheer_parentId_not_null', 'OrganizationCheer_organizationId_not_null'],
    ['ParentCheer_childId_not_null', 'OrganizationCheer_studentId_not_null'],
    ['ParentCheer_message_not_null', 'OrganizationCheer_message_not_null'],
    ['ParentCheer_createdAt_not_null', 'OrganizationCheer_createdAt_not_null']
  ] LOOP
    IF EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = '"OrganizationCheer"'::regclass AND conname = pair[1]
    ) THEN
      EXECUTE format('ALTER TABLE "OrganizationCheer" RENAME CONSTRAINT %I TO %I', pair[1], pair[2]);
    END IF;
  END LOOP;
END $$;

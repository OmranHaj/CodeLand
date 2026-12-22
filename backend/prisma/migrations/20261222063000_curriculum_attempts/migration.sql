CREATE TABLE "CurriculumAttempt" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "levelSlug" TEXT NOT NULL,
  "unitSlug" TEXT NOT NULL,
  "unitType" TEXT NOT NULL,
  "sourceCode" TEXT NOT NULL,
  "verdict" TEXT NOT NULL,
  "method" TEXT NOT NULL,
  "feedback" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CurriculumAttempt_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "curriculum_attempt_lookup_idx" ON "CurriculumAttempt"("userId", "levelSlug", "unitSlug", "unitType", "verdict");
ALTER TABLE "CurriculumAttempt" ADD CONSTRAINT "CurriculumAttempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

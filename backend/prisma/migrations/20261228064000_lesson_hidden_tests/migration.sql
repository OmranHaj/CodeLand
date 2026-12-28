CREATE TABLE "LessonTestCase" (
  "id" TEXT NOT NULL,
  "lessonId" TEXT NOT NULL,
  "input" TEXT NOT NULL,
  "expectedOutput" TEXT NOT NULL,
  "order" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "LessonTestCase_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "LessonTestCase_lessonId_order_idx" ON "LessonTestCase"("lessonId", "order");

ALTER TABLE "LessonTestCase"
  ADD CONSTRAINT "LessonTestCase_lessonId_fkey"
  FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "TypingProgress" (
    "userId" TEXT NOT NULL,
    "state" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TypingProgress_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "TypingProgress" ADD CONSTRAINT "TypingProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

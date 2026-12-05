-- AlterTable
ALTER TABLE "Referral" ADD COLUMN     "countedAt" TIMESTAMP(3),
ADD COLUMN     "memberSince" TIMESTAMP(3);

-- Friends in the channel now started their stay when they joined. They count
-- once they have stayed the programme's hold (checked by the bot); for a
-- student who has already reached the goal, they count as they did.
UPDATE "Referral" SET "memberSince" = "joinedAt" WHERE "status" = 'JOINED';
UPDATE "Referral" r SET "countedAt" = r."joinedAt"
  FROM "User" u
  WHERE u."id" = r."referrerId" AND u."referralGoalAt" IS NOT NULL AND r."status" = 'JOINED';

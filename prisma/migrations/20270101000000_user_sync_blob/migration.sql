-- CreateTable
CREATE TABLE "UserSyncBlob" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "guestId" TEXT,
    "kind" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserSyncBlob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UserSyncBlob_userId_idx" ON "UserSyncBlob"("userId");

-- CreateIndex
CREATE INDEX "UserSyncBlob_guestId_idx" ON "UserSyncBlob"("guestId");

-- CreateIndex
CREATE UNIQUE INDEX "UserSyncBlob_userId_kind_key" ON "UserSyncBlob"("userId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "UserSyncBlob_guestId_kind_key" ON "UserSyncBlob"("guestId", "kind");

-- AddForeignKey
ALTER TABLE "UserSyncBlob" ADD CONSTRAINT "UserSyncBlob_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

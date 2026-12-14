-- 案件ごとの「その他連絡先」（自由記入。暗号化して保存。既存データは空欄）
ALTER TABLE "Case" ADD COLUMN "otherContacts" TEXT NOT NULL DEFAULT '';

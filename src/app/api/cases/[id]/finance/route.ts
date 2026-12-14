import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { caseInclude, serializeCase, encryptOpposingCounsel } from "@/lib/case-query";
import { getAccessibleCaseOrNull } from "@/lib/case-access";
import { encryptField } from "@/lib/crypto";
import { computeAutoStage } from "@/lib/business/stage";

interface FinanceBody {
  caseClassification?: string;
  opposingParty?: string;
  opposingPartyPhone?: string;
  opposingPartyContactMethod?: string;
  opposingCounselOffice?: string;
  opposingCounselPersonName?: string;
  opposingCounselPhone?: string;
  opposingCounselFax?: string;
  opposingCounselEmail?: string;
  opposingCounselContactMethod?: string;
  otherContacts?: string;
  engagementDate?: string;
  noticeSentDate?: string;
  filingDate?: string;
  closedDate?: string;
  claimAmount?: number | "" | null;
  retainerFee?: number | "" | null;
  recoveredAmount?: number | "" | null;
  expectedFee?: number | "" | null;
  expectedFeeDate?: string;
  customFields?: { label: string; value: string }[];
}

function toNullableInt(v: number | "" | null | undefined): number | null | undefined {
  if (v === undefined) return undefined;
  if (v === "" || v === null) return null;
  return Math.round(Number(v));
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "認証が必要です" }, { status: 401 });

  const { id } = await params;
  const existing = await getAccessibleCaseOrNull(id, user.id);
  if (!existing) return NextResponse.json({ error: "案件が見つかりません" }, { status: 404 });

  const body = (await req.json()) as FinanceBody;
  const data: Prisma.CaseUpdateInput = {};
  if (body.caseClassification !== undefined) data.caseClassification = body.caseClassification;
  if (body.opposingParty !== undefined) data.opposingParty = encryptField(body.opposingParty);
  if (body.opposingPartyPhone !== undefined) data.opposingPartyPhone = encryptField(body.opposingPartyPhone);
  if (body.opposingPartyContactMethod !== undefined) data.opposingPartyContactMethod = body.opposingPartyContactMethod;
  Object.assign(
    data,
    encryptOpposingCounsel({
      office: body.opposingCounselOffice,
      personName: body.opposingCounselPersonName,
      phone: body.opposingCounselPhone,
      fax: body.opposingCounselFax,
      email: body.opposingCounselEmail,
      contactMethod: body.opposingCounselContactMethod,
    })
  );
  if (body.otherContacts !== undefined) data.otherContacts = encryptField(body.otherContacts);
  if (body.engagementDate !== undefined) data.engagementDate = body.engagementDate;
  if (body.noticeSentDate !== undefined) data.noticeSentDate = body.noticeSentDate;
  if (body.filingDate !== undefined) data.filingDate = body.filingDate;
  if (body.closedDate !== undefined) data.closedDate = body.closedDate;
  const claimAmount = toNullableInt(body.claimAmount);
  if (claimAmount !== undefined) data.claimAmount = claimAmount;
  const retainerFee = toNullableInt(body.retainerFee);
  if (retainerFee !== undefined) data.retainerFee = retainerFee;
  const recoveredAmount = toNullableInt(body.recoveredAmount);
  if (recoveredAmount !== undefined) data.recoveredAmount = recoveredAmount;
  const expectedFee = toNullableInt(body.expectedFee);
  if (expectedFee !== undefined) data.expectedFee = expectedFee;
  if (body.expectedFeeDate !== undefined) data.expectedFeeDate = body.expectedFeeDate;
  if (body.customFields !== undefined) data.customFields = body.customFields;

  // ステータス自動遷移（v10 3.1）：受任日/終結日の入力に連動して「受任前」→「受任・対応中」→「終結」
  const autoStage = computeAutoStage(
    { stage: existing.stage, engagementDate: existing.engagementDate },
    { engagementDate: body.engagementDate, closedDate: body.closedDate }
  );
  if (autoStage) data.stage = autoStage;
  // v29：終結日が入力されると案件は一覧から非表示になる（経費入力などにも出なくなる）。終結日を空にすると再び表示される。
  if (body.closedDate !== undefined) {
    data.hidden = body.closedDate.trim() !== "";
  }

  const updated = await prisma.case.update({ where: { id }, data, include: caseInclude });
  return NextResponse.json(serializeCase(updated));
}

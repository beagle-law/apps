"use client";

import { COLORS, FONT_MINCHO, BALL_COLOR } from "@/lib/constants";
import type { Case } from "@/lib/types";

interface Props {
  cases: Case[];
  onSelect: (id: string) => void;
}

// PCで案件を選ぶ前の中央画面：表示中の案件をカードで一覧にする（左の一覧の検索・絞り込みがそのまま反映される）
export default function CaseCardGrid({ cases, onSelect }: Props) {
  const list = cases.filter((c) => !c.isPrivate);
  if (list.length === 0) {
    return <p className="text-sm text-center py-20" style={{ color: COLORS.slate }}>該当する案件がありません</p>;
  }
  return (
    <div>
      <p className="text-xs mb-3" style={{ color: COLORS.slate }}>案件 {list.length}件（左の欄の検索・絞り込みが反映されます。カードを押すと案件が開きます）</p>
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
        {list.map((c) => (
          <button
            key={c.id}
            onClick={() => onSelect(c.id)}
            className="text-left p-3 rounded flex flex-col gap-1 transition hover:shadow-md"
            style={{ backgroundColor: COLORS.card, border: `1px solid ${COLORS.brassLight}` }}
          >
            <div className="flex items-center gap-2 text-xs flex-wrap">
              <span style={{ color: COLORS.slate }}>{c.clientNumber !== null ? `顧客No.${c.clientNumber}　` : ""}案件No.{c.caseNumber}</span>
              <span className="font-bold" style={{ color: BALL_COLOR[c.ballOwner] }}>{c.ballOwner}{c.ballAssignee ? `：${c.ballAssignee}` : ""}</span>
              {c.hidden && <span className="px-1.5 rounded-full" style={{ border: `1px solid ${COLORS.slate}`, color: COLORS.slate }}>非表示</span>}
            </div>
            {c.clientName && <p className="text-xs" style={{ color: COLORS.slate }}>{c.clientName}</p>}
            <p className="text-sm font-semibold leading-snug break-words" style={{ fontFamily: FONT_MINCHO }}>{c.title}</p>
            {c.courtCaseNumber && <p className="text-xs break-words" style={{ color: COLORS.slate }}>{c.courtCaseNumber}</p>}
            <p className="text-xs mt-auto pt-1" style={{ color: COLORS.slate }}>{c.stage}</p>
          </button>
        ))}
      </div>
    </div>
  );
}

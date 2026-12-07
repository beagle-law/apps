"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { COLORS } from "@/lib/constants";
import type { Case, Client } from "@/lib/types";

interface Props {
  clients: Client[];
  cases: Case[];
  value: string;
  onChange: (clientId: string) => void;
}

// 顧客の選択欄。顧客名・顧客No.・案件番号・案件名で検索できる。
// 検索していないときは、既定で「動いている案件（非表示でも終結でもない案件）がある顧客」だけを候補にする。
export default function ClientPicker({ clients, cases, value, onChange }: Props) {
  const [query, setQuery] = useState("");
  const [activeOnly, setActiveOnly] = useState(true);
  const q = query.trim().toLowerCase();

  const ownCases = cases.filter((c) => !c.isPrivate && c.clientId);
  const activeIds = new Set(ownCases.filter((c) => !c.hidden && c.stage !== "終結").map((c) => c.clientId));
  const matches = (c: Client) =>
    c.companyName.toLowerCase().includes(q) ||
    String(c.clientNumber ?? "") === q ||
    ownCases.some((k) => k.clientId === c.id && (k.caseNumber.toLowerCase() === q || k.title.toLowerCase().includes(q)));
  // 検索中は、動いている案件のない顧客も含めて探す
  const options = clients.filter((c) => (q ? matches(c) : !activeOnly || activeIds.has(c.id) || c.id === value));

  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      <div className="flex items-center gap-2 px-2 py-1.5 rounded" style={{ border: `1px solid ${COLORS.brassLight}`, backgroundColor: COLORS.card }}>
        <Search size={15} color={COLORS.slate} />
        <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="顧客名・案件名・案件番号で検索" className="text-sm outline-none flex-1 min-w-0 bg-transparent" />
      </div>
      <label className="flex items-center gap-1.5 text-xs" style={{ color: COLORS.slate }}>
        <input type="checkbox" checked={activeOnly} disabled={!!q} onChange={(e) => setActiveOnly(e.target.checked)} />
        動いている案件の顧客だけを表示する（検索中は全顧客から探します）
      </label>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="text-sm p-2 rounded outline-none w-full min-w-0" style={{ border: `1px solid ${COLORS.brassLight}` }}>
        <option value="">顧客を選択（候補{options.length}件）</option>
        {options.map((c) => <option key={c.id} value={c.id}>{c.clientNumber ? `No.${c.clientNumber}　` : ""}{c.companyName}</option>)}
      </select>
    </div>
  );
}

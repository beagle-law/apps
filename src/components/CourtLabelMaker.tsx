"use client";

import { useMemo, useState } from "react";
import { Download, Copy, Check } from "lucide-react";
import { COLORS, FONT_MINCHO } from "@/lib/constants";
import { COURTS, COURTS_FETCHED_ON } from "@/lib/courtData";
import { courtLabelLines, downloadCourtLabel, type Court } from "@/lib/courtLabel";

const KIND_ORDER = ["高等裁判所", "地方裁判所", "家庭裁判所", "簡易裁判所", "その他"] as const;
const kindOf = (name: string): (typeof KIND_ORDER)[number] =>
  /^知的財産高等裁判所|高等裁判所/.test(name) ? "高等裁判所" : /簡易裁判所/.test(name) && !/地方裁判所|家庭裁判所/.test(name) ? "簡易裁判所" : /家庭裁判所/.test(name) ? "家庭裁判所" : /地方裁判所/.test(name) ? "地方裁判所" : "その他";

// 送付先ラベル：都道府県→裁判所を選ぶと、郵便番号・所在地・宛名の3行のラベル（Word）を作る
export default function CourtLabelMaker({ onError }: { onError: (msg: string) => void }) {
  const prefs = useMemo(() => {
    const seen: string[] = [];
    for (const c of COURTS) if (!seen.includes(c.pref)) seen.push(c.pref);
    return seen;
  }, []);
  const [pref, setPref] = useState("");
  const [courtKey, setCourtKey] = useState("");
  const [copied, setCopied] = useState(false);

  const courtsInPref = useMemo(() => COURTS.filter((c) => c.pref === pref), [pref]);
  const grouped = useMemo(
    () => KIND_ORDER.map((k) => ({ kind: k, list: courtsInPref.filter((c) => kindOf(c.name) === k) })).filter((g) => g.list.length > 0),
    [courtsInPref]
  );
  const court: Court | undefined = courtsInPref.find((c) => `${c.name}|${c.zip}` === courtKey);
  const lines = court ? courtLabelLines(court) : null;

  const copyText = async () => {
    if (!lines) return;
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      onError("コピーに失敗しました");
    }
  };

  const selectStyle = { border: `1px solid ${COLORS.brassLight}`, backgroundColor: COLORS.card } as const;

  return (
    <div className="rounded p-5" style={{ backgroundColor: COLORS.card, border: `1px solid ${COLORS.brassLight}` }}>
      <p className="text-sm font-bold mb-1" style={{ fontFamily: FONT_MINCHO, color: COLORS.navy }}>送付先ラベル（裁判所）</p>
      <p className="text-xs mb-4" style={{ color: COLORS.slate }}>郵送先の都道府県と裁判所を選ぶと、郵便番号・所在地・宛名の3行のラベルをWord（ＭＳ明朝14pt）で作ります。</p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
        <label className="text-xs" style={{ color: COLORS.slate }}>
          都道府県
          <select value={pref} onChange={(e) => { setPref(e.target.value); setCourtKey(""); }} className="mt-1 w-full text-sm p-2 rounded outline-none" style={selectStyle}>
            <option value="">選択してください</option>
            {prefs.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        <label className="text-xs" style={{ color: COLORS.slate }}>
          裁判所
          <select value={courtKey} onChange={(e) => setCourtKey(e.target.value)} disabled={!pref} className="mt-1 w-full text-sm p-2 rounded outline-none disabled:opacity-50" style={selectStyle}>
            <option value="">{pref ? `選択してください（${courtsInPref.length}か所）` : "先に都道府県を選んでください"}</option>
            {grouped.map((g) => (
              <optgroup key={g.kind} label={g.kind}>
                {g.list.map((c) => <option key={`${c.name}|${c.zip}`} value={`${c.name}|${c.zip}`}>{c.name}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
      </div>

      {lines && court && (
        <>
          <div className="rounded p-4 mb-3" style={{ backgroundColor: "#fff", border: `1px solid ${COLORS.brassLight}`, fontFamily: '"ＭＳ 明朝", "MS Mincho", serif', fontSize: 18, lineHeight: 1.7 }}>
            {lines.map((l, i) => <div key={i}>{l}</div>)}
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => { try { downloadCourtLabel(court); } catch (e) { onError(e instanceof Error ? e.message : "ラベルの作成に失敗しました"); } }} className="flex items-center gap-1.5 text-sm font-bold px-4 py-2 rounded" style={{ backgroundColor: COLORS.navy, color: "#fff" }}>
              <Download size={14} /> Wordでダウンロード
            </button>
            <button onClick={copyText} className="flex items-center gap-1.5 text-sm font-bold px-4 py-2 rounded" style={{ border: `1px solid ${COLORS.navy}`, color: COLORS.navy }}>
              {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "コピーしました" : "文字をコピー"}
            </button>
          </div>
        </>
      )}

      <p className="text-xs mt-4" style={{ color: COLORS.slate }}>
        出典：裁判所ウェブサイト「各地の裁判所の所在地・電話番号等一覧」（{COURTS_FETCHED_ON}時点）。郵便番号は裁判所が公表しているものです。移転などがあり得るため、重要な送付の前に最新の所在地もご確認ください。
      </p>
    </div>
  );
}

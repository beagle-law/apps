"use client";

import { useEffect, useRef, useState } from "react";
import {
  X,
  Trash2,
  User,
  Calendar,
  Landmark,
  Phone,
  Mail,
  MapPin,
  Send,
  Receipt,
  Navigation,
  Clock,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  ChevronLeft,
  ChevronRight,
  Plus,
  Save,
  Pencil,
  Upload,
  Download,
  Settings,
} from "lucide-react";
import {
  COLORS,
  FONT_MINCHO,
  STAGES,
  STAGE_COLOR,
  BALL_OWNERS,
  BALL_COLOR,
  STAFF_MEMBERS,
  EXPENSE_CATEGORIES,
  POA_STATUSES,
  CONTRACT_STATUSES,
  RETAINER_STATUSES,
  cycleValue,
  engagementStatusColor,
} from "@/lib/constants";
import { formatDate, formatDateShort, formatDateTime, relativeDayLabel, todayStr, currentYearMonth, shiftYearMonth, formatYearMonth } from "@/lib/dates";
import type { Case, Contact, TimeCharge, CustomField, CaseClassification } from "@/lib/types";
import { emptyContact, isExpenseBilled } from "@/lib/types";
import DepositEditor from "@/components/DepositEditor";
import { enqueueMemo, getPendingMemos, removePendingMemo, subscribePending, isNetworkFailure, type PendingMemo } from "@/lib/offline-queue";
import { AutoGrowTextarea, Badge, FieldLabel, Pill, TextInput } from "@/components/ui";
import TimeChargeForm from "@/components/TimeChargeForm";
import { formatYen } from "@/lib/business/invoice";
import { summarizeByPerson, formatTotalDuration, formatDuration } from "@/lib/business/timecharge";
import * as api from "@/lib/api-client";

interface Props {
  selectedCase: Case;
  onCaseUpdated: (c: Case) => void;
  onCaseDeleted: (id: string) => void;
  onOpenClient: (clientId: string) => void;
  onCreateInvoice?: (clientId: string) => void;
  classifications: CaseClassification[];
  onAddClassification: (name: string) => Promise<CaseClassification>;
  onError: (msg: string) => void;
  currentUserName?: string;
  isAdmin?: boolean;
}

// v14：案件詳細の各カードは個別に非表示にでき、表示状態は端末ごとの表示設定として保持する（データではないためlocalStorage）。
const CASE_SECTIONS: { key: string; label: string }[] = [
  { key: "checklist", label: "受任関連チェック" },
  { key: "updates", label: "経過記録" },
  { key: "timecharge", label: "タイムチャージ" },
  { key: "expenses", label: "実費" },
  { key: "claimMemo", label: "主張予定メモ" },
  { key: "caseInfo", label: "案件情報" },
  { key: "courtInfo", label: "訴訟関係者情報" },
  { key: "hearings", label: "期日" },
];
const SECTION_VISIBILITY_KEY = "beagle_case_detail_hidden_sections";

function loadHiddenSections(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(SECTION_VISIBILITY_KEY);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

function financeDraftFromCase(c: Case) {
  return {
    caseClassification: c.caseClassification,
    opposingParty: c.opposingParty,
    opposingPartyPhone: c.opposingPartyPhone,
    opposingPartyContactMethod: c.opposingPartyContactMethod,
    opposingCounselOffice: c.opposingCounselOffice,
    opposingCounselPersonName: c.opposingCounselPersonName,
    opposingCounselPhone: c.opposingCounselPhone,
    opposingCounselFax: c.opposingCounselFax,
    opposingCounselEmail: c.opposingCounselEmail,
    opposingCounselContactMethod: c.opposingCounselContactMethod,
    otherContacts: c.otherContacts,
    engagementDate: c.engagementDate,
    noticeSentDate: c.noticeSentDate,
    filingDate: c.filingDate,
    claimAmount: c.claimAmount,
    recoveredAmount: c.recoveredAmount,
    retainerFee: c.retainerFee,
    expectedFee: c.expectedFee,
    expectedFeeDate: c.expectedFeeDate,
    customFields: c.customFields,
  };
}

export default function CaseDetailPanel({ selectedCase, onCaseUpdated, onCaseDeleted, onOpenClient, onCreateInvoice, classifications, onAddClassification, onError, currentUserName, isAdmin }: Props) {
  const [newUpdateText, setNewUpdateText] = useState("");
  const [titleDraft, setTitleDraft] = useState(selectedCase.title);
  const [caseNumberDraft, setCaseNumberDraft] = useState(selectedCase.caseNumber);
  const [financeDraft, setFinanceDraft] = useState(financeDraftFromCase(selectedCase));
  const [financeSaved, setFinanceSaved] = useState(true);
  const [courtInfoSaved, setCourtInfoSaved] = useState(true);
  const [newClaimMemoText, setNewClaimMemoText] = useState("");
  const [newLaneText, setNewLaneText] = useState({ task: "", memo: "" });
  const [editingClaimMemoId, setEditingClaimMemoId] = useState<string | null>(null);
  const [claimMemoEditDraft, setClaimMemoEditDraft] = useState("");
  const [uploadingClaimMemoImageId, setUploadingClaimMemoImageId] = useState<string | null>(null);
  const claimMemoFileInputs = useRef<Record<string, HTMLInputElement | null>>({});
  const [claimMemoLightbox, setClaimMemoLightbox] = useState<{ memoId: string; image: Case["claimMemos"][number]["images"][number] } | null>(null);
  const [newClassificationInput, setNewClassificationInput] = useState("");
  const [newHearing, setNewHearing] = useState({ date: "", content: "", docDeadline: "", nextHearingDate: "" });
  const [editingHearingId, setEditingHearingId] = useState<string | null>(null);
  const [hearingDraft, setHearingDraft] = useState({ date: "", content: "", docDeadline: "", nextHearingDate: "" });
  const [newExpenseForm, setNewExpenseForm] = useState({
    date: "",
    amount: "",
    category: "",
    origin: "事務所",
    destination: "",
    route: "",
    notes: "",
  });
  const [newDeposit, setNewDeposit] = useState({ date: "", amount: "", notes: "" });
  const [editingDepositId, setEditingDepositId] = useState<string | null>(null);
  const [calculatingRoute, setCalculatingRoute] = useState(false);
  const [caseTimeCharges, setCaseTimeCharges] = useState<TimeCharge[]>([]);
  const [tcMonth, setTcMonth] = useState(currentYearMonth());
  const [tcReload, setTcReload] = useState(0);
  const [expMonth, setExpMonth] = useState(currentYearMonth());
  const [timeChargeRateSaved, setTimeChargeRateSaved] = useState(String(selectedCase.timeChargeRate ?? ""));
  const [courtInfoDraft, setCourtInfoDraft] = useState<{ courtCaseNumber: string; courtClerk: Contact }>({
    courtCaseNumber: "",
    courtClerk: emptyContact(),
  });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [hiddenSections, setHiddenSections] = useState<Set<string>>(() => new Set());
  const [showSectionSettings, setShowSectionSettings] = useState(false);

  useEffect(() => {
    setHiddenSections(loadHiddenSections());
  }, []);

  const persistHiddenSections = (next: Set<string>) => {
    setHiddenSections(next);
    try {
      window.localStorage.setItem(SECTION_VISIBILITY_KEY, JSON.stringify([...next]));
    } catch {
      // localStorageが使えない環境（プライベートモード等）では表示設定を保存しないだけで動作は継続する
    }
  };

  const toggleSectionVisible = (key: string) => {
    const next = new Set(hiddenSections);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    persistHiddenSections(next);
  };

  const showAllSections = () => persistHiddenSections(new Set());

  useEffect(() => {
    setTitleDraft(selectedCase.title);
    setCaseNumberDraft(selectedCase.caseNumber);
    setFinanceDraft(financeDraftFromCase(selectedCase));
    setFinanceSaved(true);
    setCourtInfoSaved(true);
    setNewClaimMemoText("");
    setEditingClaimMemoId(null);
    setClaimMemoLightbox(null);
    setTimeChargeRateSaved(String(selectedCase.timeChargeRate ?? ""));
    setCourtInfoDraft({
      courtCaseNumber: selectedCase.courtCaseNumber || "",
      courtClerk: { ...emptyContact(), ...selectedCase.courtClerk },
    });
    setConfirmDelete(false);
    setEditingHearingId(null);
    setTcMonth(currentYearMonth());
    setExpMonth(currentYearMonth());
    api.fetchCaseTimeCharges(selectedCase.id).then(setCaseTimeCharges).catch(() => setCaseTimeCharges([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCase.id]);

  // タイムチャージを、この画面から追加・訂正・削除したときに、集計を取り直す
  useEffect(() => {
    if (tcReload === 0) return;
    api.fetchCaseTimeCharges(selectedCase.id).then(setCaseTimeCharges).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tcReload]);

  const run = async (fn: () => Promise<Case>) => {
    try {
      const updated = await fn();
      onCaseUpdated(updated);
    } catch (e) {
      onError(e instanceof Error ? e.message : "保存に失敗しました");
    }
  };

  const changeStage = (stage: string) => {
    if (stage === selectedCase.stage) return;
    run(() => api.patchCase(selectedCase.id, { stage, autoNote: `ステータスを「${stage}」に変更` }));
  };
  // v29：終結日を入力すると案件は非表示になる（サーバー側で連動）。終結日を消すと再び表示される。
  const saveClosedDate = (date: string) => run(() => api.patchFinance(selectedCase.id, { closedDate: date }));
  const changeBallOwner = (owner: string) => {
    if (owner === selectedCase.ballOwner) return;
    run(() => api.patchCase(selectedCase.id, { ballOwner: owner, autoNote: `ボール（次のアクション）を「${owner}」に更新` }));
  };
  const changeBallAssignee = (name: string) => {
    const next = selectedCase.ballAssignee === name ? "" : name;
    run(() => api.patchCase(selectedCase.id, { ballAssignee: next }));
  };
  const toggleHidden = () => {
    if (!selectedCase.hidden && !window.confirm("この案件を一覧から非表示にします（案件一覧・今後の期日に表示されなくなります）。よろしいですか？")) return;
    run(() => api.patchCase(selectedCase.id, { hidden: !selectedCase.hidden }));
  };
  const saveTitle = () => {
    const next = titleDraft.trim();
    if (!next || next === selectedCase.title) {
      setTitleDraft(selectedCase.title);
      return;
    }
    run(() => api.patchCase(selectedCase.id, { title: next }));
  };
  // v13：顧客から複数案件が生じた場合に「213-1」のような枝番を任意で付加できるよう、案件Noを直接編集可能にする。
  const saveCaseNumber = () => {
    const next = caseNumberDraft.trim();
    if (!next || next === selectedCase.caseNumber) {
      setCaseNumberDraft(selectedCase.caseNumber);
      return;
    }
    run(() => api.patchCase(selectedCase.id, { caseNumber: next }));
  };

  const cycleEngagement = (field: "poaStatus" | "contractStatus" | "retainerStatus", list: readonly string[]) => {
    const nextVal = cycleValue(list, selectedCase[field]);
    run(() => api.patchCase(selectedCase.id, { [field]: nextVal } as Partial<Case>));
  };

  // v10 4.2：案件情報／主張予定メモ／訴訟関係者情報の3カードは、入力中は自動保存せず
  // 右上の「保存」ボタン押下時にまとめて保存する方式に変更。
  const saveCourtInfo = () => {
    api
      .patchCase(selectedCase.id, {
        courtCaseNumber: courtInfoDraft.courtCaseNumber,
        courtClerk: courtInfoDraft.courtClerk,
      })
      .then((updated) => {
        onCaseUpdated(updated);
        setCourtInfoSaved(true);
      })
      .catch((e) => onError(e instanceof Error ? e.message : "保存に失敗しました"));
  };

  const addClaimMemoEntry = () => {
    if (!newClaimMemoText.trim()) return;
    run(() => api.addClaimMemo(selectedCase.id, newClaimMemoText.trim()));
    setNewClaimMemoText("");
  };
  // 電波がない・弱いときは、端末に一時保存して、つながったときに自動で送信する（v29）
  const [pendingMemos, setPendingMemos] = useState<PendingMemo[]>([]);
  useEffect(() => {
    const refresh = () => setPendingMemos(getPendingMemos(selectedCase.id));
    refresh();
    return subscribePending(refresh);
  }, [selectedCase.id]);

  const addLaneMemo = async (lane: "task" | "memo") => {
    const text = newLaneText[lane].trim();
    if (!text) return;
    setNewLaneText((prev) => ({ ...prev, [lane]: "" }));
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      enqueueMemo(selectedCase.id, text, lane);
      return;
    }
    try {
      onCaseUpdated(await api.addClaimMemo(selectedCase.id, text, lane));
    } catch (e) {
      if (isNetworkFailure(e)) {
        enqueueMemo(selectedCase.id, text, lane);
      } else {
        setNewLaneText((prev) => ({ ...prev, [lane]: text }));
        onError(e instanceof Error ? e.message : "保存に失敗しました");
      }
    }
  };
  const moveClaimMemo = (memoId: string, lane: "task" | "memo") => run(() => api.moveClaimMemo(selectedCase.id, memoId, lane));
  const removeClaimMemoEntry = (memoId: string) => run(() => api.deleteClaimMemo(selectedCase.id, memoId));
  const startEditClaimMemo = (m: { id: string; content: string }) => {
    setEditingClaimMemoId(m.id);
    setClaimMemoEditDraft(m.content);
  };
  const cancelEditClaimMemo = () => setEditingClaimMemoId(null);
  const saveClaimMemoEdit = () => {
    if (!editingClaimMemoId || !claimMemoEditDraft.trim()) return;
    api
      .updateClaimMemo(selectedCase.id, editingClaimMemoId, claimMemoEditDraft.trim())
      .then((updated) => {
        onCaseUpdated(updated);
        setEditingClaimMemoId(null);
      })
      .catch((e) => onError(e instanceof Error ? e.message : "保存に失敗しました"));
  };

  // v14：主張予定メモへのスクリーンショット等の画像添付
  const uploadClaimMemoImage = async (memoId: string, file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      onError("ファイルサイズは5MBまでです");
      return;
    }
    setUploadingClaimMemoImageId(memoId);
    try {
      const updated = await api.uploadClaimMemoImage(selectedCase.id, memoId, file);
      onCaseUpdated(updated);
    } catch (e) {
      onError(e instanceof Error ? e.message : "アップロードに失敗しました");
    } finally {
      setUploadingClaimMemoImageId(null);
    }
  };
  const removeClaimMemoImage = (memoId: string, imageId: string) =>
    run(() => api.deleteClaimMemoImage(selectedCase.id, memoId, imageId));

  // カードの外をクリックしたら（フォーカスがカードの外へ出たら）、未保存の内容を自動で保存する
  const autoSaveOnLeave = (e: React.FocusEvent<HTMLElement>, saved: boolean, save: () => void) => {
    const next = e.relatedTarget as Node | null;
    if (next && e.currentTarget.contains(next)) return;
    if (!saved) save();
  };

  const saveFinance = () => {
    api
      .patchFinance(selectedCase.id, financeDraft)
      .then((updated) => {
        onCaseUpdated(updated);
        setFinanceSaved(true);
      })
      .catch((e) => onError(e instanceof Error ? e.message : "保存に失敗しました"));
  };

  const saveTimeChargeRate = () => {
    const rate = timeChargeRateSaved.trim() === "" ? null : Math.round(Number(timeChargeRateSaved));
    run(() => api.patchCase(selectedCase.id, { timeChargeRate: rate }));
  };

  const addClassificationInline = async () => {
    const name = newClassificationInput.trim();
    if (!name) return;
    try {
      await onAddClassification(name);
      setFinanceDraft((prev) => ({ ...prev, caseClassification: name }));
      setFinanceSaved(false);
      setNewClassificationInput("");
    } catch (e) {
      onError(e instanceof Error ? e.message : "分類の追加に失敗しました");
    }
  };

  const updateCustomField = (idx: number, updates: Partial<CustomField>) => {
    setFinanceDraft((prev) => ({
      ...prev,
      customFields: prev.customFields.map((f, i) => (i === idx ? { ...f, ...updates } : f)),
    }));
    setFinanceSaved(false);
  };
  const addCustomField = () => {
    setFinanceDraft((prev) => ({ ...prev, customFields: [...prev.customFields, { label: "", value: "" }] }));
    setFinanceSaved(false);
  };
  const removeCustomField = (idx: number) => {
    setFinanceDraft((prev) => ({ ...prev, customFields: prev.customFields.filter((_, i) => i !== idx) }));
    setFinanceSaved(false);
  };

  const addUpdateEntry = () => {
    if (!newUpdateText.trim()) return;
    run(() => api.addUpdate(selectedCase.id, newUpdateText.trim()));
    setNewUpdateText("");
  };
  const removeUpdateEntry = (updateId: string) => run(() => api.deleteUpdate(selectedCase.id, updateId));

  const addHearingEntry = () => {
    if (!newHearing.content.trim()) return;
    // 初回期日などで「期日」（記録日）が空のときは、今日の日付で記録する
    run(() => api.addHearing(selectedCase.id, { ...newHearing, date: newHearing.date || todayStr() }));
    setNewHearing({ date: "", content: "", docDeadline: "", nextHearingDate: "" });
  };
  const removeHearing = (hearingId: string) => run(() => api.deleteHearing(selectedCase.id, hearingId));

  const startEditHearing = (h: { id: string; date: string; content: string; docDeadline: string; nextHearingDate: string }) => {
    setEditingHearingId(h.id);
    setHearingDraft({ date: h.date, content: h.content, docDeadline: h.docDeadline, nextHearingDate: h.nextHearingDate });
  };
  const cancelEditHearing = () => setEditingHearingId(null);
  const saveHearingEdit = () => {
    if (!editingHearingId || !hearingDraft.date || !hearingDraft.content.trim()) return;
    api
      .updateHearing(selectedCase.id, editingHearingId, hearingDraft)
      .then((updated) => {
        onCaseUpdated(updated);
        setEditingHearingId(null);
      })
      .catch((e) => onError(e instanceof Error ? e.message : "保存に失敗しました"));
  };

  const addExpenseEntry = () => {
    if (!newExpenseForm.date || !newExpenseForm.category || !newExpenseForm.amount) return;
    run(() =>
      api.addExpense(selectedCase.id, {
        date: newExpenseForm.date,
        amount: Number(newExpenseForm.amount),
        category: newExpenseForm.category,
        origin: newExpenseForm.origin,
        destination: newExpenseForm.destination,
        route: newExpenseForm.route,
        notes: newExpenseForm.notes,
      })
    );
    setNewExpenseForm({ date: "", amount: "", category: "", origin: "事務所", destination: "", route: "", notes: "" });
  };
  const removeExpense = (expenseId: string) => run(() => api.deleteExpense(selectedCase.id, expenseId));

  // 預り金の入金（v27）：経費とは別枠で記録し、預り金の残高（入金計 − 経費計）を表示する
  const addDepositEntry = () => {
    if (!newDeposit.date || !newDeposit.amount) return;
    run(async () => {
      const updated = await api.addDeposit(selectedCase.id, { date: newDeposit.date, amount: Number(newDeposit.amount), notes: newDeposit.notes });
      setNewDeposit({ date: newDeposit.date, amount: "", notes: "" });
      return updated;
    });
  };
  const saveDepositEdit = (depositId: string, patch: { date: string; amount: number; notes: string }) =>
    run(async () => {
      const updated = await api.updateDeposit(selectedCase.id, depositId, patch);
      setEditingDepositId(null);
      return updated;
    });
  const removeDepositEntry = (depositId: string) => {
    if (!window.confirm("この預り金の入金を削除します。よろしいですか？")) return;
    run(() => api.deleteDeposit(selectedCase.id, depositId));
  };

  const calculateRoute = async () => {
    if (!newExpenseForm.origin.trim() || !newExpenseForm.destination.trim()) return;
    setCalculatingRoute(true);
    try {
      const res = await api.aiCalculateRoute(newExpenseForm.origin, newExpenseForm.destination);
      setNewExpenseForm((prev) => ({ ...prev, route: res.route, amount: prev.amount || String(res.fare) }));
    } catch (e) {
      onError(e instanceof Error ? e.message : "経路の自動計算に失敗しました");
    } finally {
      setCalculatingRoute(false);
    }
  };

  // xlsxはサイズが大きいため、アプリ起動時の読み込みを軽くする目的で使用時にのみ読み込む。
  const exportExpensesToExcel = async () => {
    const XLSX = await import("xlsx");
    const rows: (string | number)[][] = [
      ["実費一覧"],
      [`案件No.${selectedCase.caseNumber}`, selectedCase.title, `依頼者：${selectedCase.clientName}`],
      [],
      ["日付", "内訳", "金額", "経路", "備考"],
      ...selectedCase.expenses.map((e) => [formatDateShort(e.date), e.category, e.amount, e.route, e.notes]),
      [],
      ["合計", "", selectedCase.expenses.reduce((sum, e) => sum + e.amount, 0), "", ""],
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = [{ wch: 16 }, { wch: 14 }, { wch: 12 }, { wch: 44 }, { wch: 28 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "実費一覧");
    XLSX.writeFile(wb, `実費一覧_${selectedCase.caseNumber}.xlsx`);
  };

  const doDeleteCase = async () => {
    try {
      await api.deleteCaseApi(selectedCase.id);
      onCaseDeleted(selectedCase.id);
    } catch (e) {
      onError(e instanceof Error ? e.message : "削除に失敗しました");
    }
  };

  // 主張予定メモ1件分の表示（通常案件の主張予定メモ・個人メモのカード共通）。moveToを渡すとレーン間の移動ボタン／ドラッグ移動が有効になる（個人メモ用、v21）。
  const renderClaimMemoItem = (m: Case["claimMemos"][number], moveTo?: "task" | "memo") => (
            editingClaimMemoId === m.id ? (
              <div key={m.id} className="text-sm p-2.5 rounded flex flex-col gap-2" style={{ backgroundColor: COLORS.paper, border: `1px solid ${COLORS.brassLight}` }}>
                {/* 編集中も、どの顧客・案件のメモかが分かるように顧客名・案件名と日時・作成者を表示する */}
                <div className="text-xs flex flex-col gap-0.5" style={{ color: COLORS.slate }}>
                  {!selectedCase.isPrivate && (selectedCase.clientName || selectedCase.title) && (
                    <p className="font-bold" style={{ color: COLORS.navy }}>
                      {selectedCase.clientNumber !== null ? `顧客No.${selectedCase.clientNumber}　` : ""}{selectedCase.title.includes(selectedCase.clientName) ? selectedCase.title : `${selectedCase.clientName}${selectedCase.title ? `　${selectedCase.title}` : ""}`}
                    </p>
                  )}
                  <p>{formatDateTime(m.createdAt)}{m.author && <>　<span className="font-bold">{m.author}</span></>}</p>
                </div>
                <AutoGrowTextarea value={claimMemoEditDraft} onChange={(e) => setClaimMemoEditDraft(e.target.value)} rows={3} className="w-full text-sm p-2 rounded outline-none resize-none" style={{ border: `1px solid ${COLORS.brassLight}` }} />
                <div className="flex justify-end gap-2">
                  <button onClick={cancelEditClaimMemo} className="text-xs px-2.5 py-1 rounded" style={{ color: COLORS.slate }}>キャンセル</button>
                  <button onClick={saveClaimMemoEdit} disabled={!claimMemoEditDraft.trim()} className="flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded disabled:opacity-40" style={{ backgroundColor: COLORS.navy, color: "#fff" }}><Save size={12} /> 保存</button>
                </div>
              </div>
            ) : (
              <div
                key={m.id}
                className="text-sm p-2.5 rounded group"
                style={{ backgroundColor: COLORS.paper }}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs" style={{ color: COLORS.slate }}>{formatDateTime(m.createdAt)}{m.author && <>　<span className="font-bold">{m.author}</span></>}</p>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {moveTo && (
                      <button onClick={() => moveClaimMemo(m.id, moveTo)} className="text-xs underline" style={{ color: COLORS.navy }}>
                        {moveTo === "memo" ? "長期メモへ →" : "← タスクへ"}
                      </button>
                    )}
                    {/* 押しやすいよう大きくする。スマホ（マウスを合わせられない画面）では常に表示し、パソコンでは従来どおりマウスを合わせたときに表示 */}
                    <span className="flex items-center gap-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition">
                      <button onClick={() => startEditClaimMemo(m)} className="p-2 rounded hover:opacity-70" style={{ color: COLORS.navy, backgroundColor: COLORS.paper }} title="編集する" aria-label="編集する"><Pencil size={20} /></button>
                      <button onClick={() => removeClaimMemoEntry(m.id)} className="p-2 rounded hover:opacity-70" style={{ color: COLORS.vermillion, backgroundColor: COLORS.paper }} title="削除する" aria-label="削除する"><X size={22} /></button>
                    </span>
                  </div>
                </div>
                {/* 内容をクリックすると編集できる（ペンのボタンでも編集可） */}
                <p className="mt-0.5 whitespace-pre-wrap cursor-text rounded hover:bg-white/60" onClick={() => startEditClaimMemo(m)} title="クリックして編集">{m.content}</p>
                <div className="flex flex-wrap items-center gap-2 mt-2">
                  {m.images.map((img) => (
                    <div key={img.id} className="relative group/img">
                      <img
                        src={`/api/cases/${selectedCase.id}/claim-memos/${m.id}/images/${img.id}`}
                        alt={img.originalFileName}
                        onClick={() => setClaimMemoLightbox({ memoId: m.id, image: img })}
                        className="rounded object-cover cursor-pointer"
                        style={{ width: 56, height: 56, border: `1px solid ${COLORS.brassLight}` }}
                      />
                      <button
                        onClick={() => removeClaimMemoImage(m.id, img.id)}
                        className="absolute -top-1.5 -right-1.5 rounded-full opacity-0 group-hover/img:opacity-100 transition"
                        style={{ backgroundColor: COLORS.card, border: `1px solid ${COLORS.brassLight}` }}
                      >
                        <X size={10} />
                      </button>
                    </div>
                  ))}
                  <button
                    onClick={() => claimMemoFileInputs.current[m.id]?.click()}
                    disabled={uploadingClaimMemoImageId === m.id}
                    title="画像を追加"
                    className="flex items-center justify-center rounded disabled:opacity-40"
                    style={{ width: 56, height: 56, border: `1px dashed ${COLORS.brassLight}`, color: COLORS.navy }}
                  >
                    <Upload size={14} />
                  </button>
                  <input
                    ref={(el) => { claimMemoFileInputs.current[m.id] = el; }}
                    type="file"
                    accept="image/png,image/jpeg,image/gif,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) uploadClaimMemoImage(m.id, file);
                      e.target.value = "";
                    }}
                  />
                </div>
              </div>
            )
  );

  // 主張予定メモカード（v13：積み重ね式。v14：画像添付に対応）。通常表示・個人メモの簡易表示の両方から使う。
  const claimMemoCard = (
    <div className="rounded p-5" style={{ backgroundColor: COLORS.card, border: `1px solid ${COLORS.brassLight}` }}>
      <h3 className="text-sm font-bold mb-3" style={{ fontFamily: FONT_MINCHO, color: COLORS.navy, letterSpacing: "0.05em" }}>主張予定メモ</h3>
      <div className="flex flex-col gap-2 mb-4">
        <AutoGrowTextarea value={newClaimMemoText} onChange={(e) => setNewClaimMemoText(e.target.value)} placeholder="主張予定のメモを自由に記入..." rows={3} className="text-sm p-2 rounded outline-none resize-none" style={{ border: `1px solid ${COLORS.brassLight}` }} />
        <button onClick={addClaimMemoEntry} disabled={!newClaimMemoText.trim()} className="self-end flex items-center gap-1.5 text-sm font-bold px-3 py-1.5 rounded transition disabled:opacity-40" style={{ backgroundColor: COLORS.navy, color: "#fff" }}>
          <Send size={13} /> メモを追加
        </button>
      </div>
      {!selectedCase.detailLoaded ? (
        <p className="text-sm py-2" style={{ color: COLORS.slate }}>読み込み中...</p>
      ) : selectedCase.claimMemos.length === 0 ? (
        <p className="text-sm py-2" style={{ color: COLORS.slate }}>まだメモがありません。</p>
      ) : (
        <div className="flex flex-col gap-2">
          {selectedCase.claimMemos.map((m) => renderClaimMemoItem(m))}
        </div>
      )}
    </div>
  );

  // v14：個人メモ（isPrivate）は主張予定メモだけで十分なため、他のカードを省いた簡易表示にする。
  if (selectedCase.isPrivate) {
    return (
      <>
        <div className="max-w-6xl mx-auto flex flex-col gap-5">
          <p className="text-xs px-1" style={{ color: COLORS.slate }}>記載された内容は他のメンバーは閲覧できません。</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
            {(["task", "memo"] as const).map((lane) => (
              <div
                key={lane}
                className="rounded p-5"
                style={{ backgroundColor: COLORS.card, border: `1px solid ${COLORS.brassLight}` }}
              >
                <h3 className="text-sm font-bold mb-3" style={{ fontFamily: FONT_MINCHO, color: COLORS.navy, letterSpacing: "0.05em" }}>
                  {lane === "task" ? "近日中に処理するタスク" : "長期的なメモ"}
                </h3>
                <div className="flex flex-col gap-2 mb-4">
                  <AutoGrowTextarea
                    value={newLaneText[lane]}
                    onChange={(e) => setNewLaneText((prev) => ({ ...prev, [lane]: e.target.value }))}
                    placeholder={lane === "task" ? "タスクを記入..." : "メモを記入..."}
                    rows={3}
                    className="text-sm p-2 rounded outline-none resize-none"
                    style={{ border: `1px solid ${COLORS.brassLight}` }}
                  />
                  <button onClick={() => addLaneMemo(lane)} disabled={!newLaneText[lane].trim()} className="self-end flex items-center gap-1.5 text-sm font-bold px-3 py-1.5 rounded transition disabled:opacity-40" style={{ backgroundColor: COLORS.navy, color: "#fff" }}>
                    <Send size={13} /> 追加
                  </button>
                </div>
                {(() => {
                  const items = selectedCase.claimMemos.filter((m) => (m.lane || "memo") === lane);
                  const waiting = pendingMemos.filter((m) => m.lane === lane);
                  if (items.length === 0 && waiting.length === 0) return <p className="text-sm py-2" style={{ color: COLORS.slate }}>{lane === "task" ? "タスクはありません。" : "メモはありません。"}</p>;
                  return (
                    <div className="flex flex-col gap-2">
                      {waiting.map((m) => (
                        <div key={m.id} className="rounded p-3 text-sm" style={{ backgroundColor: "#FBF3E0", border: `1px dashed ${COLORS.amber}` }}>
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="text-xs font-bold" style={{ color: COLORS.amber }}>未送信（電波がつながると自動で送信されます）</span>
                            <button onClick={() => removePendingMemo(m.id)} className="text-xs underline" style={{ color: COLORS.slate }}>取り消す</button>
                          </div>
                          <p className="whitespace-pre-wrap">{m.content}</p>
                        </div>
                      ))}
                      {items.map((m) => renderClaimMemoItem(m, lane === "task" ? "memo" : "task"))}
                    </div>
                  );
                })()}
              </div>
            ))}
          </div>
        </div>
        {claimMemoLightbox && (
          <div
            className="fixed inset-0 z-30 flex items-center justify-center p-4"
            style={{ backgroundColor: "rgba(27,42,74,0.8)" }}
            onClick={() => setClaimMemoLightbox(null)}
          >
            <div className="flex flex-col items-center gap-3 max-w-3xl max-h-full" onClick={(e) => e.stopPropagation()}>
              <img
                src={`/api/cases/${selectedCase.id}/claim-memos/${claimMemoLightbox.memoId}/images/${claimMemoLightbox.image.id}`}
                alt={claimMemoLightbox.image.originalFileName}
                className="rounded"
                style={{ maxWidth: "100%", maxHeight: "80vh" }}
              />
              <div className="flex items-center gap-2">
                <a
                  href={`/api/cases/${selectedCase.id}/claim-memos/${claimMemoLightbox.memoId}/images/${claimMemoLightbox.image.id}`}
                  download={claimMemoLightbox.image.originalFileName || undefined}
                  className="flex items-center gap-1.5 text-sm font-bold px-3 py-1.5 rounded"
                  style={{ backgroundColor: COLORS.card, color: COLORS.navy }}
                >
                  <Download size={14} /> ダウンロード
                </a>
                <button
                  onClick={() => setClaimMemoLightbox(null)}
                  className="flex items-center gap-1.5 text-sm font-bold px-3 py-1.5 rounded"
                  style={{ backgroundColor: COLORS.card, color: COLORS.slate }}
                >
                  <X size={14} /> 閉じる
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <>
    <div className="max-w-2xl lg:max-w-none mx-auto grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="rounded p-5" style={{ backgroundColor: COLORS.card, border: `1px solid ${COLORS.brassLight}` }}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 text-xs" style={{ color: COLORS.slate }}>
              <span className="flex-shrink-0">案件No.</span>
              <input
                type="text"
                value={caseNumberDraft}
                onChange={(e) => setCaseNumberDraft(e.target.value)}
                onBlur={saveCaseNumber}
                title="枝番（例：213-1）を任意で付加できます"
                className="text-xs px-1.5 py-0.5 rounded outline-none"
                style={{ border: `1px solid ${COLORS.brassLight}`, width: 100 }}
              />
              {selectedCase.isPrivate && (
                <Badge color={COLORS.brass}>個人メモ</Badge>
              )}
            </div>
            <input
              type="text"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={saveTitle}
              className="text-xl mt-1 w-full rounded outline-none px-1.5 py-1"
              style={{ fontFamily: FONT_MINCHO, letterSpacing: "0.02em", border: `1px solid ${COLORS.brassLight}` }}
            />
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            {!selectedCase.isPrivate && (
              <div className="relative">
                <button onClick={() => setShowSectionSettings((v) => !v)} className="p-1.5 rounded hover:opacity-70" style={{ color: COLORS.slate }} title="カードの表示設定">
                  <Settings size={16} />
                </button>
                {showSectionSettings && (
                  <div className="absolute right-0 top-full mt-1 z-20 rounded p-3 text-sm" style={{ backgroundColor: COLORS.card, border: `1px solid ${COLORS.brassLight}`, boxShadow: "0 2px 8px rgba(0,0,0,0.15)", width: 220 }}>
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-bold" style={{ color: COLORS.ink }}>表示するカード</p>
                      <button onClick={showAllSections} className="text-xs underline flex-shrink-0" style={{ color: COLORS.navy }}>全て表示にする</button>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {CASE_SECTIONS.map((s) => (
                        <label key={s.key} className="flex items-center gap-2 text-xs cursor-pointer">
                          <input type="checkbox" checked={!hiddenSections.has(s.key)} onChange={() => toggleSectionVisible(s.key)} />
                          {s.label}
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            <button onClick={toggleHidden} className="p-1.5 rounded hover:opacity-70" style={{ color: COLORS.slate }} title={selectedCase.hidden ? "一覧に表示する" : "一覧から非表示にする"}>
              {selectedCase.hidden ? <Eye size={16} /> : <EyeOff size={16} />}
            </button>
            {confirmDelete ? (
              <div className="flex items-center gap-1 text-xs">
                <button onClick={doDeleteCase} className="underline font-bold" style={{ color: COLORS.vermillion }}>削除確定</button>
                <button onClick={() => setConfirmDelete(false)} className="underline" style={{ color: COLORS.slate }}>取消</button>
              </div>
            ) : (
              <button onClick={() => setConfirmDelete(true)} className="p-1.5 rounded hover:opacity-70" style={{ color: COLORS.slate }} title="案件を削除">
                <Trash2 size={16} />
              </button>
            )}
          </div>
        </div>

        {!selectedCase.isPrivate && (
          <div className="flex flex-wrap gap-4 mt-4 text-sm" style={{ color: COLORS.slate }}>
            <span className="flex items-center gap-1.5">
              <User size={14} /> 依頼者：
              {selectedCase.clientId ? (
                <button onClick={() => onOpenClient(selectedCase.clientId)} className="underline hover:opacity-70" style={{ color: COLORS.navy }}>
                  {selectedCase.clientName}
                </button>
              ) : (
                selectedCase.clientName
              )}
            </span>
            {selectedCase.deadline && (
              <span className="flex items-center gap-1.5"><Calendar size={14} /> 期限：{formatDate(selectedCase.deadline)}</span>
            )}
          </div>
        )}

        <div className="mt-4">
          <FieldLabel>ステータス</FieldLabel>
          <div className="flex gap-1.5 flex-wrap">
            {STAGES.map((s) => (
              <Pill key={s} active={selectedCase.stage === s} color={STAGE_COLOR[s]} onClick={() => changeStage(s)}>{s}</Pill>
            ))}
          </div>
          {selectedCase.stage === "終結" && (
            <div className="mt-2 p-2.5 rounded flex flex-col gap-1.5" style={{ backgroundColor: COLORS.paper, border: `1px solid ${COLORS.brassLight}` }}>
              <label className="text-xs font-bold" style={{ color: COLORS.ink }}>
                終結日
                <TextInput
                  type="date"
                  value={selectedCase.closedDate}
                  onChange={(e) => saveClosedDate(e.target.value)}
                  className="mt-1 w-full"
                />
              </label>
              <p className="text-xs" style={{ color: selectedCase.closedDate ? COLORS.moss : COLORS.vermillion }}>
                {selectedCase.closedDate
                  ? "終結日が入力されたため、この案件は案件一覧から非表示になっています（経費入力などにも出なくなります）。終結日を消すと再び表示されます。"
                  : "終結日を入力すると、案件一覧から非表示になります（経費入力などにも出なくなります）。"}
              </p>
            </div>
          )}
        </div>

        <div className="mt-5 p-3 rounded" style={{ backgroundColor: COLORS.paper, border: `1px solid ${BALL_COLOR[selectedCase.ballOwner]}` }}>
          <p className="text-xs mb-1.5 font-bold" style={{ color: COLORS.ink }}>ボール（次のアクションを持っているのは誰か）</p>
          <div className="flex gap-1.5 flex-wrap">
            {BALL_OWNERS.map((o) => (
              <Pill key={o} active={selectedCase.ballOwner === o} color={BALL_COLOR[o]} onClick={() => changeBallOwner(o)}>{o}</Pill>
            ))}
          </div>
          {selectedCase.ballOwner === "事務所" && (
            <div className="flex gap-1.5 flex-wrap mt-2">
              {STAFF_MEMBERS.map((m) => (
                <Pill key={m} active={selectedCase.ballAssignee === m} color={COLORS.vermillion} onClick={() => changeBallAssignee(m)}>{m}</Pill>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 受任関連チェック */}
      {!hiddenSections.has("checklist") && (
      <div className="rounded p-5" style={{ backgroundColor: COLORS.card, border: `1px solid ${COLORS.brassLight}` }}>
        <h3 className="text-sm font-bold mb-3" style={{ fontFamily: FONT_MINCHO, color: COLORS.navy, letterSpacing: "0.05em" }}>受任関連チェック</h3>
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-sm">委任状</span>
            <button onClick={() => cycleEngagement("poaStatus", POA_STATUSES)} className="text-xs font-bold px-3 py-1 rounded-full" style={{ color: "#fff", backgroundColor: engagementStatusColor(selectedCase.poaStatus) }}>{selectedCase.poaStatus}</button>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm">委任契約書</span>
            <button onClick={() => cycleEngagement("contractStatus", CONTRACT_STATUSES)} className="text-xs font-bold px-3 py-1 rounded-full" style={{ color: "#fff", backgroundColor: engagementStatusColor(selectedCase.contractStatus) }}>{selectedCase.contractStatus}</button>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm">預り金</span>
            <button onClick={() => cycleEngagement("retainerStatus", RETAINER_STATUSES)} className="text-xs font-bold px-3 py-1 rounded-full" style={{ color: "#fff", backgroundColor: engagementStatusColor(selectedCase.retainerStatus) }}>{selectedCase.retainerStatus}</button>
          </div>
        </div>
        <p className="text-xs mt-3" style={{ color: COLORS.slate }}>クリックで状態を切り替えます。</p>
      </div>
      )}

      {/* 経過記録 */}
      {!hiddenSections.has("updates") && (
      <div className="rounded p-5" style={{ backgroundColor: COLORS.card, border: `1px solid ${COLORS.brassLight}` }}>
        <h3 className="text-sm font-bold mb-4" style={{ fontFamily: FONT_MINCHO, color: COLORS.navy, letterSpacing: "0.05em" }}>経過記録</h3>
        <div className="flex flex-col gap-2 mb-5">
          <textarea value={newUpdateText} onChange={(e) => setNewUpdateText(e.target.value)} placeholder="進捗・対応内容を記録..." rows={3} className="text-sm p-2 rounded outline-none resize-none" style={{ border: `1px solid ${COLORS.brassLight}` }} />
          <button onClick={addUpdateEntry} disabled={!newUpdateText.trim()} className="self-end flex items-center gap-1.5 text-sm font-bold px-3 py-1.5 rounded transition disabled:opacity-40" style={{ backgroundColor: COLORS.navy, color: "#fff" }}>
            <Send size={13} /> 記録を追加
          </button>
        </div>
        {!selectedCase.detailLoaded ? (
          <p className="text-sm py-6 text-center" style={{ color: COLORS.slate }}>読み込み中...</p>
        ) : selectedCase.updates.length === 0 ? (
          <p className="text-sm py-6 text-center" style={{ color: COLORS.slate }}>まだ記録がありません。</p>
        ) : (
          <div className="flex flex-col gap-4 pl-4" style={{ borderLeft: `2px solid ${COLORS.brassLight}` }}>
            {selectedCase.updates.map((u) => (
              <div key={u.id} className="relative group">
                <div className="absolute rounded-full" style={{ width: 9, height: 9, backgroundColor: u.auto ? COLORS.brassLight : COLORS.brass, left: -21, top: 5 }} />
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs" style={{ color: COLORS.slate }}>{formatDateTime(u.timestamp)}　<span className="font-bold">{u.author}</span></p>
                  <button onClick={() => removeUpdateEntry(u.id)} className="opacity-0 group-hover:opacity-100 transition flex-shrink-0" style={{ color: COLORS.slate }}><X size={12} /></button>
                </div>
                <p className="text-sm mt-0.5 whitespace-pre-wrap" style={u.auto ? { fontStyle: "italic", color: COLORS.slate } : {}}>{u.note}</p>
              </div>
            ))}
          </div>
        )}
      </div>
      )}
    </div>

    <div className="flex flex-col gap-5">
      {/* タイムチャージ集計 */}
      {!hiddenSections.has("timecharge") && (caseTimeCharges.length > 0 || selectedCase.isTimeChargeCase) && (() => {
        const monthCharges = caseTimeCharges.filter((t) => t.date.startsWith(tcMonth));
        const monthHours = monthCharges.reduce((s, t) => s + t.hours, 0);
        const rateNum = Number(timeChargeRateSaved) || 0;
        return (
          <div className="rounded p-5" style={{ backgroundColor: COLORS.card, border: `1px solid ${COLORS.brassLight}` }}>
            <h3 className="text-sm font-bold mb-3 flex items-center gap-1.5" style={{ fontFamily: FONT_MINCHO, color: COLORS.navy, letterSpacing: "0.05em" }}>
              <Clock size={15} /> タイムチャージ集計
            </h3>
            {/* この案件のタイムチャージを、この画面から入力する（案件はこの案件に固定） */}
            <div className="rounded p-3 mb-4" style={{ backgroundColor: COLORS.paper, border: `1px solid ${COLORS.brassLight}` }}>
              <p className="text-xs font-bold mb-1.5" style={{ color: COLORS.navy }}>タイムチャージを入力</p>
              <TimeChargeForm
                compact
                workerChoices={isAdmin ? STAFF_MEMBERS : undefined}
                defaultWorker={currentUserName}
                cases={[selectedCase]}
                presetCaseId={selectedCase.id}
                presetNonce={0}
                refreshToken={caseTimeCharges.map((t) => `${t.id}${t.date}${t.startTime}${t.endTime}${t.hours}${t.content}`).join("|")}
                onAdded={() => setTcReload((n) => n + 1)}
                onChanged={() => setTcReload((n) => n + 1)}
                onError={onError}
              />
            </div>
            <div className="flex items-center justify-between mb-3">
              <button onClick={() => setTcMonth((m) => shiftYearMonth(m, -1))} style={{ color: COLORS.slate }}><ChevronLeft size={16} /></button>
              <span className="text-sm font-bold">{formatYearMonth(tcMonth)}</span>
              <button onClick={() => setTcMonth((m) => shiftYearMonth(m, 1))} style={{ color: COLORS.slate }}><ChevronRight size={16} /></button>
            </div>
            <p className="text-sm font-bold mb-1">
              当月合計：{formatTotalDuration(monthCharges.map((t) => t.hours))}
              <span className="font-normal text-xs" style={{ color: COLORS.slate }}>（{monthCharges.length}件）</span>
            </p>
            <p className="text-xs mb-3" style={{ color: COLORS.slate }}>
              全期間合計：{formatTotalDuration(caseTimeCharges.map((t) => t.hours))}（{caseTimeCharges.length}件）
            </p>
            <label className="text-xs flex items-center gap-2 mb-3" style={{ color: COLORS.slate }}>
              時間単価（円）
              <TextInput type="number" value={timeChargeRateSaved} onChange={(e) => setTimeChargeRateSaved(e.target.value)} onBlur={saveTimeChargeRate} style={{ width: 120 }} />
              {rateNum > 0 && <span style={{ color: COLORS.ink }}>稼働報酬額：{formatYen(Math.round(monthHours * rateNum))}</span>}
            </label>
            <div className="flex flex-col gap-1.5">
              {summarizeByPerson(monthCharges).map((p) => (
                <details key={p.name} className="rounded" style={{ backgroundColor: COLORS.paper }}>
                  <summary className="flex items-center justify-between text-sm p-2 cursor-pointer select-none">
                    <span>{p.name}</span>
                    <span style={{ color: COLORS.slate }}>{formatTotalDuration(monthCharges.filter((t) => t.personName === p.name).map((t) => t.hours))}　<span className="text-xs">（{p.count}件）</span></span>
                  </summary>
                  <div className="flex flex-col gap-1.5 px-2 pb-2 pt-1" style={{ borderTop: `1px solid ${COLORS.brassLight}` }}>
                    {monthCharges
                      .filter((t) => t.personName === p.name)
                      .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
                      .map((t) => (
                        <div key={t.id} className="text-xs" style={{ color: COLORS.ink }}>
                          <div className="flex items-baseline gap-2 flex-wrap">
                            <span style={{ color: COLORS.slate }}>{formatDateShort(t.date)}</span>
                            <span className="font-bold">{t.startTime && t.endTime ? `${t.startTime}〜${t.endTime}` : "時刻なし"}</span>
                            <span>{formatDuration(t.hours)}</span>
                            {t.billed && <span className="px-1.5 py-0.5 rounded-full" style={{ backgroundColor: COLORS.moss, color: "#fff" }}>請求済み</span>}
                          </div>
                          {t.content && <p className="mt-0.5 whitespace-pre-wrap" style={{ color: COLORS.slate }}>{t.content}</p>}
                        </div>
                      ))}
                  </div>
                </details>
              ))}
            </div>
          </div>
        );
      })()}

      {/* 実費 */}
      {!hiddenSections.has("expenses") && (
      <div className="rounded p-5" style={{ backgroundColor: COLORS.card, border: `1px solid ${COLORS.brassLight}` }}>
        <h3 className="text-sm font-bold mb-3 flex items-center gap-1.5" style={{ fontFamily: FONT_MINCHO, color: COLORS.navy, letterSpacing: "0.05em" }}><Receipt size={15} /> 実費</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-2">
          <TextInput type="date" value={newExpenseForm.date} onChange={(e) => setNewExpenseForm({ ...newExpenseForm, date: e.target.value })} />
          <input list="expense-categories" type="text" placeholder="内訳" value={newExpenseForm.category} onChange={(e) => setNewExpenseForm({ ...newExpenseForm, category: e.target.value })} className="text-sm p-2 rounded outline-none" style={{ border: `1px solid ${COLORS.brassLight}` }} />
          <datalist id="expense-categories">{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
          <TextInput type="number" placeholder="金額" value={newExpenseForm.amount} onChange={(e) => setNewExpenseForm({ ...newExpenseForm, amount: e.target.value })} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2">
          <TextInput type="text" placeholder="出発地" value={newExpenseForm.origin} onChange={(e) => setNewExpenseForm({ ...newExpenseForm, origin: e.target.value })} />
          <TextInput type="text" placeholder="到着地" value={newExpenseForm.destination} onChange={(e) => setNewExpenseForm({ ...newExpenseForm, destination: e.target.value })} />
        </div>
        <div className="flex gap-2 mb-2">
          <button onClick={calculateRoute} disabled={calculatingRoute || !newExpenseForm.origin.trim() || !newExpenseForm.destination.trim()} className="flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded disabled:opacity-40 flex-shrink-0" style={{ backgroundColor: COLORS.brass, color: "#fff" }}>
            <Navigation size={13} /> 経路を自動計算
          </button>
          <TextInput type="text" placeholder="経路" value={newExpenseForm.route} onChange={(e) => setNewExpenseForm({ ...newExpenseForm, route: e.target.value })} className="flex-1" />
        </div>
        <div className="flex gap-2 mb-3">
          <TextInput type="text" placeholder="備考" value={newExpenseForm.notes} onChange={(e) => setNewExpenseForm({ ...newExpenseForm, notes: e.target.value })} className="flex-1" />
          <button onClick={addExpenseEntry} disabled={!newExpenseForm.date || !newExpenseForm.category || !newExpenseForm.amount} className="text-sm font-bold px-3 rounded disabled:opacity-40" style={{ backgroundColor: COLORS.navy, color: "#fff" }}>追加</button>
        </div>

        <div className="flex items-center justify-between mb-2">
          <button onClick={() => setExpMonth((m) => shiftYearMonth(m, -1))} style={{ color: COLORS.slate }}><ChevronLeft size={16} /></button>
          <span className="text-sm font-bold">{formatYearMonth(expMonth)}</span>
          <button onClick={() => setExpMonth((m) => shiftYearMonth(m, 1))} style={{ color: COLORS.slate }}><ChevronRight size={16} /></button>
        </div>
        {(() => {
          const monthExpenses = selectedCase.expenses.filter((e) => e.date.startsWith(expMonth));
          if (monthExpenses.length === 0) {
            return <p className="text-sm py-2" style={{ color: COLORS.slate }}>この月の実費はありません。</p>;
          }
          return (
            <>
              <div className="flex flex-col gap-2 mb-3">
                {monthExpenses.map((e) => (
                  <div key={e.id} className="flex items-center justify-between gap-2 text-sm p-2 rounded" style={{ backgroundColor: COLORS.paper }}>
                    <div className="flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs" style={{ color: COLORS.slate }}>{formatDateShort(e.date)}</span>
                        <Badge color={COLORS.brass}>{e.category}</Badge>
                        <span className="font-bold">¥{e.amount.toLocaleString("ja-JP")}</span>
                        <Badge color={isExpenseBilled(e) ? COLORS.moss : COLORS.slate}>{e.billedInInvoiceId ? "請求書反映済" : e.billedManually ? "請求済み" : "請求書未作成"}</Badge>
                      </div>
                      {e.route && <p className="text-xs mt-1" style={{ color: COLORS.slate }}>{e.route}</p>}
                      {e.notes && <p className="text-xs mt-0.5" style={{ color: COLORS.slate }}>{e.notes}</p>}
                    </div>
                    <button onClick={() => removeExpense(e.id)} style={{ color: COLORS.slate }}><X size={14} /></button>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold">当月合計：¥{monthExpenses.reduce((s, e) => s + e.amount, 0).toLocaleString("ja-JP")}</p>
                <button onClick={exportExpensesToExcel} className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded" style={{ backgroundColor: COLORS.moss, color: "#fff" }}>
                  <FileSpreadsheet size={13} /> Excelで出力
                </button>
              </div>
            </>
          );
        })()}

        {onCreateInvoice && (
          selectedCase.clientId ? (
            <button
              onClick={() => onCreateInvoice(selectedCase.clientId!)}
              title="この案件の顧客の、請求書作成画面を開きます"
              className="w-full mt-3 flex items-center justify-center gap-1.5 text-sm font-bold py-2 rounded hover:opacity-90"
              style={{ backgroundColor: COLORS.navy, color: "#fff" }}
            >
              <FileText size={14} /> 請求書を作成する
            </button>
          ) : (
            <p className="mt-3 text-xs" style={{ color: COLORS.slate }}>顧客が設定されていないため、請求書は作成できません（案件情報で顧客を設定してください）。</p>
          )
        )}

        {/* 預り金の入金履歴（経費とは別枠） */}
        {(() => {
          const deposits = [...selectedCase.deposits].sort((a, b) => b.date.localeCompare(a.date));
          const depositTotal = deposits.reduce((s, d) => s + d.amount, 0);
          const expenseTotal = selectedCase.expenses.reduce((s, e) => s + e.amount, 0);
          const balance = depositTotal - expenseTotal;
          return (
            <div className="mt-4 pt-4" style={{ borderTop: `1px solid ${COLORS.brassLight}` }}>
              <h4 className="text-sm font-bold mb-2" style={{ fontFamily: FONT_MINCHO, color: COLORS.navy }}>預り金の入金</h4>
              <div className="flex flex-col sm:flex-row gap-2 mb-2">
                <TextInput type="date" value={newDeposit.date} onChange={(e) => setNewDeposit({ ...newDeposit, date: e.target.value })} />
                <TextInput type="number" placeholder="入金額（プラス）" value={newDeposit.amount} onChange={(e) => setNewDeposit({ ...newDeposit, amount: e.target.value })} className="sm:w-40" />
                <TextInput type="text" placeholder="メモ（任意）" value={newDeposit.notes} onChange={(e) => setNewDeposit({ ...newDeposit, notes: e.target.value })} className="flex-1" />
                <button onClick={addDepositEntry} disabled={!newDeposit.date || !newDeposit.amount} className="text-sm font-bold px-3 py-2 rounded disabled:opacity-40" style={{ backgroundColor: COLORS.navy, color: "#fff" }}>追加</button>
              </div>
              {deposits.length === 0 ? (
                <p className="text-sm py-1" style={{ color: COLORS.slate }}>預り金の入金はありません。</p>
              ) : (
                <div className="flex flex-col gap-2 mb-2">
                  {deposits.map((d) =>
                    editingDepositId === d.id ? (
                      <DepositEditor key={d.id} deposit={d} onSave={(patch) => saveDepositEdit(d.id, patch)} onCancel={() => setEditingDepositId(null)} />
                    ) : (
                    <div key={d.id} className="flex items-center justify-between gap-2 text-sm p-2 rounded" style={{ backgroundColor: COLORS.paper }}>
                      <div className="flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs" style={{ color: COLORS.slate }}>{d.date.replace(/-/g, "/")}</span>
                          <Badge color={COLORS.navy}>預り金入金</Badge>
                          <span className="font-bold" style={{ color: COLORS.navy }}>+¥{d.amount.toLocaleString("ja-JP")}</span>
                        </div>
                        {d.notes && <p className="text-xs mt-0.5" style={{ color: COLORS.slate }}>{d.notes}</p>}
                      </div>
                      <button onClick={() => setEditingDepositId(d.id)} title="編集" className="hover:opacity-70" style={{ color: COLORS.navy }}><Pencil size={14} /></button>
                      <button onClick={() => removeDepositEntry(d.id)} title="削除" style={{ color: COLORS.slate }}><X size={14} /></button>
                    </div>
                    )
                  )}
                </div>
              )}
              {(deposits.length > 0 || balance !== 0) && (
                <div className="text-xs rounded p-2" style={{ backgroundColor: COLORS.paper }}>
                  <p style={{ color: COLORS.slate }}>預り金の入金計　<b style={{ color: COLORS.navy }}>¥{depositTotal.toLocaleString("ja-JP")}</b>　／　経費計（全期間）　<b style={{ color: COLORS.ink }}>¥{expenseTotal.toLocaleString("ja-JP")}</b></p>
                  <p className="font-bold mt-0.5" style={{ color: balance < 0 ? COLORS.vermillion : COLORS.moss }}>
                    預り金の残高　{balance < 0 ? `−¥${Math.abs(balance).toLocaleString("ja-JP")}（不足）` : `¥${balance.toLocaleString("ja-JP")}`}
                  </p>
                </div>
              )}
            </div>
          );
        })()}
      </div>
      )}

      {!hiddenSections.has("claimMemo") && claimMemoCard}

    </div>

    <div className="flex flex-col gap-5">
      {/* 案件情報 */}
      {!hiddenSections.has("caseInfo") && (
      <div onBlur={(e) => autoSaveOnLeave(e, financeSaved, saveFinance)} className="rounded p-5" style={{ backgroundColor: COLORS.card, border: `1px solid ${COLORS.brassLight}` }}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold" style={{ fontFamily: FONT_MINCHO, color: COLORS.navy, letterSpacing: "0.05em" }}>案件情報</h3>
          <button onClick={saveFinance} disabled={financeSaved} className="flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded disabled:opacity-40" style={{ backgroundColor: COLORS.navy, color: "#fff" }}><Save size={12} /> {financeSaved ? "保存済み" : "保存"}</button>
        </div>

        <label className="flex items-center gap-2 text-xs mb-4" style={{ color: COLORS.slate }}>
          <input
            type="checkbox"
            checked={!!selectedCase.isTimeChargeCase}
            onChange={(e) => run(() => api.patchCase(selectedCase.id, { isTimeChargeCase: e.target.checked }))}
          />
          タイムチャージ案件（タイムチャージ入力の案件選択に表示する）
        </label>
        {selectedCase.isTimeChargeCase && selectedCase.stage === "終結" && (
          <p className="text-xs -mt-2 mb-4" style={{ color: COLORS.vermillion }}>
            ステータスが「終結」のため、タイムチャージ入力の案件選択には表示されません。表示するには、ステータスを「受任・対応中」に変えてください。
          </p>
        )}

        <p className="text-sm font-bold mb-1.5" style={{ color: COLORS.navy }}>相手方<span className="text-xs font-normal ml-1" style={{ color: COLORS.slate }}>（会社名・屋号・氏名）</span></p>
        <TextInput type="text" value={financeDraft.opposingParty} onChange={(e) => { setFinanceDraft({ ...financeDraft, opposingParty: e.target.value }); setFinanceSaved(false); }} className="w-full mb-3" />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <label className="text-xs" style={{ color: COLORS.slate }}>
            相手方電話番号
            <TextInput type="text" value={financeDraft.opposingPartyPhone} onChange={(e) => { setFinanceDraft({ ...financeDraft, opposingPartyPhone: e.target.value }); setFinanceSaved(false); }} className="mt-1 w-full" />
          </label>
          <label className="text-xs" style={{ color: COLORS.slate }}>
            相手方連絡方法
            <TextInput type="text" placeholder="例：メール／電話" value={financeDraft.opposingPartyContactMethod} onChange={(e) => { setFinanceDraft({ ...financeDraft, opposingPartyContactMethod: e.target.value }); setFinanceSaved(false); }} className="mt-1 w-full" />
          </label>
        </div>

        <p className="text-sm font-bold mb-2" style={{ color: COLORS.navy }}>相手方代理人/交渉先</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <label className="text-xs" style={{ color: COLORS.slate }}>
            商号
            <TextInput type="text" value={financeDraft.opposingCounselOffice} onChange={(e) => { setFinanceDraft({ ...financeDraft, opposingCounselOffice: e.target.value }); setFinanceSaved(false); }} className="mt-1 w-full" />
          </label>
          <label className="text-xs" style={{ color: COLORS.slate }}>
            氏名
            <TextInput type="text" value={financeDraft.opposingCounselPersonName} onChange={(e) => { setFinanceDraft({ ...financeDraft, opposingCounselPersonName: e.target.value }); setFinanceSaved(false); }} className="mt-1 w-full" />
          </label>
          <label className="text-xs" style={{ color: COLORS.slate }}>
            電話番号
            <TextInput type="text" value={financeDraft.opposingCounselPhone} onChange={(e) => { setFinanceDraft({ ...financeDraft, opposingCounselPhone: e.target.value }); setFinanceSaved(false); }} className="mt-1 w-full" />
          </label>
          <label className="text-xs" style={{ color: COLORS.slate }}>
            連絡方法
            <TextInput type="text" value={financeDraft.opposingCounselContactMethod} onChange={(e) => { setFinanceDraft({ ...financeDraft, opposingCounselContactMethod: e.target.value }); setFinanceSaved(false); }} className="mt-1 w-full" />
          </label>
          <label className="text-xs" style={{ color: COLORS.slate }}>
            FAX
            <TextInput type="text" value={financeDraft.opposingCounselFax} onChange={(e) => { setFinanceDraft({ ...financeDraft, opposingCounselFax: e.target.value }); setFinanceSaved(false); }} className="mt-1 w-full" />
          </label>
          <label className="text-xs" style={{ color: COLORS.slate }}>
            メールアドレス
            <TextInput type="text" value={financeDraft.opposingCounselEmail} onChange={(e) => { setFinanceDraft({ ...financeDraft, opposingCounselEmail: e.target.value }); setFinanceSaved(false); }} className="mt-1 w-full" />
          </label>
        </div>

        <label className="block text-xs mb-3" style={{ color: COLORS.slate }}>
          その他連絡先
          <textarea
            rows={3}
            value={financeDraft.otherContacts}
            onChange={(e) => { setFinanceDraft({ ...financeDraft, otherContacts: e.target.value }); setFinanceSaved(false); }}
            placeholder="上記以外の連絡先（担当者・連絡先など）を自由に記入"
            className="mt-1 w-full text-sm p-2 rounded outline-none resize-y"
            style={{ border: `1px solid ${COLORS.brassLight}`, lineHeight: 1.6 }}
          />
        </label>

        <div className="grid grid-cols-2 gap-3 mb-3">
          <label className="text-xs" style={{ color: COLORS.slate }}>
            受任日
            <TextInput type="date" value={financeDraft.engagementDate} onChange={(e) => { setFinanceDraft({ ...financeDraft, engagementDate: e.target.value }); setFinanceSaved(false); }} className="mt-1 w-full" />
          </label>
          <label className="text-xs" style={{ color: COLORS.slate }}>
            通知書発送日
            <TextInput type="date" value={financeDraft.noticeSentDate} onChange={(e) => { setFinanceDraft({ ...financeDraft, noticeSentDate: e.target.value }); setFinanceSaved(false); }} className="mt-1 w-full" />
          </label>
          <label className="text-xs" style={{ color: COLORS.slate }}>
            提訴日
            <TextInput type="date" value={financeDraft.filingDate} onChange={(e) => { setFinanceDraft({ ...financeDraft, filingDate: e.target.value }); setFinanceSaved(false); }} className="mt-1 w-full" />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3 mb-3">
          <label className="text-xs" style={{ color: COLORS.slate }}>
            請求額(税込)
            <TextInput type="number" value={financeDraft.claimAmount} onChange={(e) => { setFinanceDraft({ ...financeDraft, claimAmount: e.target.value === "" ? "" : Number(e.target.value) }); setFinanceSaved(false); }} className="mt-1 w-full" />
          </label>
          <label className="text-xs" style={{ color: COLORS.slate }}>
            回収額(税込)
            <TextInput type="number" value={financeDraft.recoveredAmount} onChange={(e) => { setFinanceDraft({ ...financeDraft, recoveredAmount: e.target.value === "" ? "" : Number(e.target.value) }); setFinanceSaved(false); }} className="mt-1 w-full" />
          </label>
          <label className="text-xs" style={{ color: COLORS.slate }}>
            着手金(税込)
            <TextInput type="number" value={financeDraft.retainerFee} onChange={(e) => { setFinanceDraft({ ...financeDraft, retainerFee: e.target.value === "" ? "" : Number(e.target.value) }); setFinanceSaved(false); }} className="mt-1 w-full" />
          </label>
          <label className="text-xs" style={{ color: COLORS.slate }}>
            見込報酬額(税込)
            <TextInput type="number" value={financeDraft.expectedFee} onChange={(e) => { setFinanceDraft({ ...financeDraft, expectedFee: e.target.value === "" ? "" : Number(e.target.value) }); setFinanceSaved(false); }} className="mt-1 w-full" />
          </label>
          <label className="text-xs" style={{ color: COLORS.slate }}>
            報酬見込日
            <TextInput type="date" value={financeDraft.expectedFeeDate} onChange={(e) => { setFinanceDraft({ ...financeDraft, expectedFeeDate: e.target.value }); setFinanceSaved(false); }} className="mt-1 w-full" />
          </label>
        </div>

        <FieldLabel>案件分類</FieldLabel>
        <input
          list="case-classifications"
          type="text"
          value={financeDraft.caseClassification}
          onChange={(e) => { setFinanceDraft({ ...financeDraft, caseClassification: e.target.value }); setFinanceSaved(false); }}
          className="text-sm p-2 rounded outline-none w-full mb-2"
          style={{ border: `1px solid ${COLORS.brassLight}` }}
        />
        <datalist id="case-classifications">
          {classifications.map((c) => <option key={c.id} value={c.name} />)}
        </datalist>
        <div className="flex gap-2 mb-4">
          <TextInput type="text" placeholder="新しい分類名" value={newClassificationInput} onChange={(e) => setNewClassificationInput(e.target.value)} className="flex-1" />
          <button onClick={addClassificationInline} disabled={!newClassificationInput.trim()} className="flex items-center gap-1 text-xs font-bold px-2.5 rounded disabled:opacity-40" style={{ border: `1px solid ${COLORS.brassLight}`, color: COLORS.navy }}><Plus size={12} /> 分類を追加</button>
        </div>

        <FieldLabel>その他の項目</FieldLabel>
        <div className="flex flex-col gap-2 mb-2">
          {financeDraft.customFields.map((f, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <TextInput type="text" placeholder="項目名" value={f.label} onChange={(e) => updateCustomField(idx, { label: e.target.value })} style={{ width: 120 }} />
              <TextInput type="text" placeholder="内容" value={f.value} onChange={(e) => updateCustomField(idx, { value: e.target.value })} className="flex-1" />
              <button onClick={() => removeCustomField(idx)} style={{ color: COLORS.slate }}><X size={13} /></button>
            </div>
          ))}
        </div>
        <button onClick={addCustomField} className="text-xs font-bold px-2.5 py-1.5 rounded" style={{ color: COLORS.navy, border: `1px solid ${COLORS.brassLight}` }}>+ 項目を追加</button>
      </div>
      )}

      {/* 訴訟関係者情報 */}
      {!hiddenSections.has("courtInfo") && (
      <div onBlur={(e) => autoSaveOnLeave(e, courtInfoSaved, saveCourtInfo)} className="rounded p-5" style={{ backgroundColor: COLORS.card, border: `1px solid ${COLORS.brassLight}` }}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold flex items-center gap-1.5" style={{ fontFamily: FONT_MINCHO, color: COLORS.navy, letterSpacing: "0.05em" }}>
            <Landmark size={15} /> 訴訟関係者情報
          </h3>
          <button onClick={saveCourtInfo} disabled={courtInfoSaved} className="flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded disabled:opacity-40" style={{ backgroundColor: COLORS.navy, color: "#fff" }}><Save size={12} /> {courtInfoSaved ? "保存済み" : "保存"}</button>
        </div>
        <FieldLabel>事件番号</FieldLabel>
        <TextInput type="text" value={courtInfoDraft.courtCaseNumber} onChange={(e) => { setCourtInfoDraft({ ...courtInfoDraft, courtCaseNumber: e.target.value }); setCourtInfoSaved(false); }} placeholder="例：東京地方裁判所 令和8年(ワ)第1234号" className="w-full mb-4" />

        <p className="text-xs font-bold mb-2" style={{ color: COLORS.slate }}>担当書記官</p>
        <div className="flex flex-col gap-2 max-w-sm">
          <TextInput type="text" placeholder="氏名" value={courtInfoDraft.courtClerk.name} onChange={(e) => { setCourtInfoDraft({ ...courtInfoDraft, courtClerk: { ...courtInfoDraft.courtClerk, name: e.target.value } }); setCourtInfoSaved(false); }} className="w-full" />
          <TextInput type="text" placeholder="所属（部・係）" value={courtInfoDraft.courtClerk.affiliation} onChange={(e) => { setCourtInfoDraft({ ...courtInfoDraft, courtClerk: { ...courtInfoDraft.courtClerk, affiliation: e.target.value } }); setCourtInfoSaved(false); }} className="w-full" />
          <div className="flex items-center gap-1.5"><Phone size={13} color={COLORS.slate} /><TextInput type="text" placeholder="電話番号" value={courtInfoDraft.courtClerk.phone} onChange={(e) => { setCourtInfoDraft({ ...courtInfoDraft, courtClerk: { ...courtInfoDraft.courtClerk, phone: e.target.value } }); setCourtInfoSaved(false); }} className="w-full" /></div>
          <div className="flex items-center gap-1.5"><span className="text-xs" style={{ color: COLORS.slate, width: 30 }}>FAX</span><TextInput type="text" placeholder="FAX番号" value={courtInfoDraft.courtClerk.fax} onChange={(e) => { setCourtInfoDraft({ ...courtInfoDraft, courtClerk: { ...courtInfoDraft.courtClerk, fax: e.target.value } }); setCourtInfoSaved(false); }} className="w-full" /></div>
          <div className="flex items-center gap-1.5"><Mail size={13} color={COLORS.slate} /><TextInput type="text" placeholder="メールアドレス" value={courtInfoDraft.courtClerk.email} onChange={(e) => { setCourtInfoDraft({ ...courtInfoDraft, courtClerk: { ...courtInfoDraft.courtClerk, email: e.target.value } }); setCourtInfoSaved(false); }} className="w-full" /></div>
        </div>
      </div>
      )}

      {/* 期日 */}
      {!hiddenSections.has("hearings") && (
      <div className="rounded p-5" style={{ backgroundColor: COLORS.card, border: `1px solid ${COLORS.brassLight}` }}>
        <h3 className="text-sm font-bold mb-3 flex items-center gap-1.5" style={{ fontFamily: FONT_MINCHO, color: COLORS.navy, letterSpacing: "0.05em" }}>
          <Calendar size={15} /> 期日
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-2">
          <label className="text-xs" style={{ color: COLORS.slate }}>
            期日（空欄なら今日の日付で記録）
            <TextInput type="date" value={newHearing.date} onChange={(e) => setNewHearing({ ...newHearing, date: e.target.value })} className="mt-1 w-full" />
          </label>
          <label className="text-xs" style={{ color: COLORS.slate }}>
            書面提出期限
            <TextInput type="date" value={newHearing.docDeadline} onChange={(e) => setNewHearing({ ...newHearing, docDeadline: e.target.value })} className="mt-1 w-full" />
          </label>
          <label className="text-xs" style={{ color: COLORS.slate }}>
            次回裁判期日
            <TextInput type="date" value={newHearing.nextHearingDate} onChange={(e) => setNewHearing({ ...newHearing, nextHearingDate: e.target.value })} className="mt-1 w-full" />
          </label>
        </div>
        <label className="text-xs" style={{ color: COLORS.slate }}>
          内容
          <textarea value={newHearing.content} onChange={(e) => setNewHearing({ ...newHearing, content: e.target.value })} placeholder="内容（例：第2回口頭弁論期日）" rows={5} className="mt-1 w-full text-sm p-2 rounded outline-none resize-none" style={{ border: `1px solid ${COLORS.brassLight}` }} />
        </label>
        <div className="flex gap-2 my-3">
          <button onClick={addHearingEntry} disabled={!newHearing.content.trim()} className="text-sm font-bold px-3 py-2 rounded disabled:opacity-40" style={{ backgroundColor: COLORS.navy, color: "#fff" }}>期日を追加</button>
        </div>

        {selectedCase.hearings.length === 0 ? (
          <p className="text-sm py-2" style={{ color: COLORS.slate }}>登録された期日はありません。</p>
        ) : (
          <div className="flex flex-col gap-2">
            {[...selectedCase.hearings].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)) || b.date.localeCompare(a.date)).map((h) =>
              editingHearingId === h.id ? (
                <div key={h.id} className="text-sm p-2.5 rounded flex flex-col gap-2" style={{ backgroundColor: COLORS.paper, border: `1px solid ${COLORS.brassLight}` }}>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <label className="text-xs" style={{ color: COLORS.slate }}>
                      期日
                      <TextInput type="date" value={hearingDraft.date} onChange={(e) => setHearingDraft({ ...hearingDraft, date: e.target.value })} className="mt-1 w-full" />
                    </label>
                    <label className="text-xs" style={{ color: COLORS.slate }}>
                      書面提出期限
                      <TextInput type="date" value={hearingDraft.docDeadline} onChange={(e) => setHearingDraft({ ...hearingDraft, docDeadline: e.target.value })} className="mt-1 w-full" />
                    </label>
                    <label className="text-xs" style={{ color: COLORS.slate }}>
                      次回裁判期日
                      <TextInput type="date" value={hearingDraft.nextHearingDate} onChange={(e) => setHearingDraft({ ...hearingDraft, nextHearingDate: e.target.value })} className="mt-1 w-full" />
                    </label>
                  </div>
                  <label className="text-xs" style={{ color: COLORS.slate }}>
                    内容
                    <textarea value={hearingDraft.content} onChange={(e) => setHearingDraft({ ...hearingDraft, content: e.target.value })} rows={4} className="mt-1 w-full text-sm p-2 rounded outline-none resize-none" style={{ border: `1px solid ${COLORS.brassLight}` }} />
                  </label>
                  <div className="flex justify-end gap-2">
                    <button onClick={cancelEditHearing} className="text-xs px-2.5 py-1 rounded" style={{ color: COLORS.slate }}>キャンセル</button>
                    <button onClick={saveHearingEdit} disabled={!hearingDraft.date || !hearingDraft.content.trim()} className="flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded disabled:opacity-40" style={{ backgroundColor: COLORS.navy, color: "#fff" }}><Save size={12} /> 保存</button>
                  </div>
                </div>
              ) : (
                <div key={h.id} className="flex items-start justify-between gap-2 text-sm p-2.5 rounded" style={{ backgroundColor: COLORS.paper }}>
                  <div>
                    <p className="font-bold" style={{ color: COLORS.slate }}>{formatDate(h.date)}（{relativeDayLabel(h.date)}）記録</p>
                    <p className="mt-0.5 whitespace-pre-wrap">{h.content}</p>
                    {h.docDeadline && (
                      <p className="text-xs mt-0.5" style={{ color: h.docDeadline < todayStr() ? COLORS.vermillion : COLORS.slate }}>書面提出期限：{formatDate(h.docDeadline)}</p>
                    )}
                    {h.nextHearingDate && (
                      <p className="text-xs mt-0.5 flex items-center gap-1" style={{ color: COLORS.vermillion }}><Calendar size={11} /> 次回裁判期日：{formatDate(h.nextHearingDate)}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <button onClick={() => startEditHearing(h)} style={{ color: COLORS.slate }} title="編集する"><Pencil size={13} /></button>
                    <button onClick={() => removeHearing(h.id)} style={{ color: COLORS.slate }}><X size={14} /></button>
                  </div>
                </div>
              )
            )}
          </div>
        )}
      </div>
      )}
    </div>
    </div>
    {claimMemoLightbox && (
      <div
        className="fixed inset-0 z-30 flex items-center justify-center p-4"
        style={{ backgroundColor: "rgba(27,42,74,0.8)" }}
        onClick={() => setClaimMemoLightbox(null)}
      >
        <div className="flex flex-col items-center gap-3 max-w-3xl max-h-full" onClick={(e) => e.stopPropagation()}>
          <img
            src={`/api/cases/${selectedCase.id}/claim-memos/${claimMemoLightbox.memoId}/images/${claimMemoLightbox.image.id}`}
            alt={claimMemoLightbox.image.originalFileName}
            className="rounded"
            style={{ maxWidth: "100%", maxHeight: "80vh" }}
          />
          <div className="flex items-center gap-2">
            <a
              href={`/api/cases/${selectedCase.id}/claim-memos/${claimMemoLightbox.memoId}/images/${claimMemoLightbox.image.id}`}
              download={claimMemoLightbox.image.originalFileName || undefined}
              className="flex items-center gap-1.5 text-sm font-bold px-3 py-1.5 rounded"
              style={{ backgroundColor: COLORS.card, color: COLORS.navy }}
            >
              <Download size={14} /> ダウンロード
            </a>
            <button
              onClick={() => setClaimMemoLightbox(null)}
              className="flex items-center gap-1.5 text-sm font-bold px-3 py-1.5 rounded"
              style={{ backgroundColor: COLORS.card, color: COLORS.slate }}
            >
              <X size={14} /> 閉じる
            </button>
          </div>
        </div>
      </div>
    )}
    </>
  );
}

export interface Hearing {
  id: string;
  date: string;
  content: string;
  docDeadline: string;
  nextHearingDate: string;
  createdAt: string;
}

export interface Expense {
  id: string;
  date: string;
  amount: number;
  category: string;
  origin: string;
  destination: string;
  route: string;
  notes: string;
  billedInInvoiceId: string | null;
  checkedForBilling: boolean;
  billedManually: boolean;
  createdAt: string;
}

/** 請求済みかどうか（請求書に反映済み、または経費入力ボードで手動チェック済み）。 */
export const isExpenseBilled = (e: { billedInInvoiceId: string | null; billedManually: boolean }) => !!e.billedInInvoiceId || e.billedManually;

// 預り金の入金履歴（v27）：経費とは別枠。金額はプラスの数字で記録する。
export interface Deposit {
  id: string;
  date: string;
  amount: number;
  notes: string;
  createdAt: string;
}

// 顧客詳細「実費履歴」用（v12 3.2）：案件を横断した実費一覧に、由来案件の情報を添えたもの。
export interface DepositWithCase extends Deposit {
  caseId: string;
  caseTitle: string;
  caseNumber: string;
}

export interface ExpenseWithCase extends Expense {
  caseId: string;
  caseTitle: string;
  caseNumber: string;
}

export interface UpdateLog {
  id: string;
  timestamp: string;
  author: string;
  note: string;
  auto: boolean;
}

export interface ClaimMemoImage {
  id: string;
  blobUrl: string;
  originalFileName: string;
  fileSize: number;
  mimeType: string;
  createdAt: string;
}

export interface ClaimMemoEntry {
  id: string;
  content: string;
  author: string;
  lane: string; // 個人メモ用：「task」=近日中に処理するタスク／「memo」=長期的なメモ
  createdAt: string;
  images: ClaimMemoImage[];
}

// 次回予定（v14）：期日以外の予定（訪問・打合せ等）
export interface CasePlan {
  id: string;
  date: string;
  content: string;
  createdAt: string;
}

export interface Contact {
  name: string;
  affiliation: string;
  phone: string;
  fax: string;
  email: string;
}

export interface CustomField {
  label: string;
  value: string;
}

export interface Case {
  /** 主張予定メモ・経過記録まで読み込み済みか（案件一覧の軽量版は false。案件を開いたときに読み込む） */
  detailLoaded: boolean;
  id: string;
  caseNumber: string;
  title: string;
  clientName: string;
  clientNumber: number | null;
  clientId: string;

  stage: string;
  closedDate: string;
  priority: string;
  ballOwner: string;
  ballAssignee: string;
  hidden: boolean;
  deadline: string;
  isTimeChargeCase: boolean;
  timeChargeRate: number | null;
  customFields: CustomField[];

  ownerId: string;
  isPrivate: boolean;

  courtCaseNumber: string;
  courtClerk: Contact;

  poaStatus: string;
  contractStatus: string;
  retainerStatus: string;

  claimMemo: string;
  claimMemos: ClaimMemoEntry[];

  caseClassification: string;
  opposingParty: string;
  opposingPartyPhone: string;
  opposingPartyContactMethod: string;
  opposingCounselOffice: string;
  opposingCounselPersonName: string;
  opposingCounselPhone: string;
  opposingCounselFax: string;
  opposingCounselEmail: string;
  opposingCounselContactMethod: string;
  otherContacts: string; // その他連絡先（自由記入）
  engagementDate: string;
  noticeSentDate: string;
  filingDate: string;
  claimAmount: number | "";
  recoveredAmount: number | ""; // 回収額（円・税込）
  retainerFee: number | "";
  expectedFee: number | "";
  expectedFeeDate: string;

  createdAt: string;
  updatedAt: string;

  hearings: Hearing[];
  expenses: Expense[];
  deposits: Deposit[];
  updates: UpdateLog[];
  plans: CasePlan[];
}

export const emptyContact = (): Contact => ({ name: "", affiliation: "", phone: "", fax: "", email: "" });

export interface Client {
  id: string;
  clientNumber: number | null;
  companyName: string;
  clientType: string; // "法人" | "個人"
  address: string;
  contactName: string;
  phone: string;
  email: string;
  contactMethod: string;
  source: string; // "紹介" | "HP経由"
  referrerName: string;
  notes: string;
  isAdvisor: boolean;
  createdAt: string;
}

export interface TimeCharge {
  id: string;
  personName: string;
  date: string;
  caseId: string;
  startTime: string;
  endTime: string;
  hours: number;
  content: string;
  billed: boolean;
  invoiceId: string | null;
  createdAt: string;
}

// v17：退勤後に改めて作業した分などを開始・終了時刻の組で複数件記録する追加稼働時間
export interface AttendanceExtraSegment {
  id: string;
  startTime: string;
  endTime: string;
  createdAt: string;
}

// 勤怠（v14、v15で有給区分を追加、v17で休憩を分数指定に変更・追加稼働時間を追加）
export interface AttendanceRecord {
  id: string;
  personName: string;
  date: string;
  clockIn: string;
  clockOut: string;
  breakMinutes: number;
  leaveType: string; // "" | "full" | "half"
  extraSegments: AttendanceExtraSegment[];
  createdAt: string;
  updatedAt: string;
}

export interface DailyReport {
  id: string;
  personName: string;
  date: string;
  caseId: string | null;
  mostImportant: string;
  todayTasks: string;
  waitingCases: string;
  workHours: string;
  remainingTasks: string;
  todaySuccess: string;
  createdAt: string;
}

export interface PasswordEntry {
  id: string;
  category: string;
  service: string;
  url: string;
  username: string;
  usernameLabel: string; // v18：ID欄の呼び方（ID・登録コード等）を項目ごとに変更できる
  password: string;
  notes: string;
  createdAt: string;
}

export interface GoalItem {
  id: string;
  text: string;
  result: string;
  note: string;
}

export interface GoalRecord {
  id: string;
  key: string;
  yearMonth: string;
  overallPercent: string;
  memo: string;
  items: GoalItem[];
}

export interface KnowhowImage {
  id: string;
  blobUrl: string;
  originalFileName: string;
  fileSize: number;
  mimeType: string;
  createdAt: string;
}

export interface KnowhowEntry {
  id: string;
  category: string;
  title: string;
  content: string;
  createdAt: string;
  images: KnowhowImage[];
}

export interface Template {
  id: string;
  name: string;
  blobUrl: string;
  originalFileName: string;
  fileSize: number;
  mimeType: string;
  updatedAt: string;
}

export interface CaseClassification {
  id: string;
  name: string;
  createdAt: string;
}

export interface InvoiceSectionItem {
  id: string;
  description: string;
  amount: number;
}

export interface InvoiceSection {
  id: string;
  type: string; // "弁護士報酬" | "実費お預かり金" | "実費ご返金" | "その他"
  customTypeLabel: string;
  applyTax: boolean;
  applyWithholding: boolean;
  items: InvoiceSectionItem[];
}

export interface InvoiceTimeChargeRow {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  hours: number;
  content: string;
  personName: string;
}

export interface InvoiceExpenseRow {
  id: string;
  date: string;
  category: string;
  amount: number;
  origin: string;
  destination: string;
  route: string;
  notes: string;
}

export interface Invoice {
  id: string;
  invoiceNumber: number;
  clientId: string | null;
  caseId: string | null; // v12で非推奨（clientIdのない過去データのみ使用）
  clientName: string;
  addressee: string;
  caseTitle: string; // v12で非推奨・表示しない
  issueDate: string;
  billingMonth: string; // 請求対象月（YYYY-MM、任意）
  honorific: string;
  dueDate: string;
  notes: string;
  sourceExpenseIds: string[];
  paid: boolean;
  paidAt: string;
  isExternal: boolean; // アプリ外で作成した請求書（請求額のみ登録）
  createdAt: string;
  sections: InvoiceSection[];
  timeCharges: InvoiceTimeChargeRow[];
  expenses: InvoiceExpenseRow[];
}

export interface User {
  id: string;
  loginId: string;
  email: string;
  displayName: string;
  role: string;
  createdAt?: string;
}

// v22：経費入力ボードの「お金の情報」カード（月に紐づかないフリー入力）
export interface MoneyCard {
  id: string;
  content: string;
  createdAt: string;
}

// パスワード管理のカテゴリ（v36）
export interface PasswordCategory {
  id: string;
  name: string;
}

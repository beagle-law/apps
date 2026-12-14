import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";
import { COURT_LABEL_TEMPLATE_BASE64 } from "@/lib/courtLabelTemplate";

/** 裁判所1か所分のデータ（裁判所の公式サイト「各地の裁判所の所在地・電話番号等一覧」より）。 */
export interface Court {
  pref: string; // 都道府県
  name: string; // 宛名に使う裁判所名（例：東京地方裁判所、東京地方裁判所立川支部、立川簡易裁判所）
  zip: string; // 郵便番号（例：100-8920）
  address: string; // 所在地（アクセス案内を除いたもの）
}

const toFullWidth = (s: string) =>
  s.replace(/[0-9A-Za-z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0));

/** 郵便番号：100-8920 → 〒１００－８９２０ */
export function formatZipLine(zip: string): string {
  return `〒${toFullWidth(zip).replace(/-/g, "－")}`;
}

/** 所在地：数字を全角にし、番地の区切りのハイフンを「―」にそろえる（例：東京都千代田区霞が関1-1-4 → 東京都千代田区霞が関１―１―４） */
export function formatAddressLine(address: string): string {
  return toFullWidth(address.replace(/(\d)[-－ー‐−―]+(?=\d)/g, "$1―")).replace(/\s+/g, "");
}

/** 宛名：「〇〇裁判所　御中」 */
export const formatNameLine = (name: string) => `${name}　御中`;

export function courtLabelLines(c: Court): [string, string, string] {
  return [formatZipLine(c.zip), formatAddressLine(c.address), formatNameLine(c.name)];
}

const escapeXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** 雛形のWord（ＭＳ明朝14pt・3行）の文字だけを差し替えて、.docx のデータを返す。 */
export function buildCourtLabelDocx(c: Court): Uint8Array {
  const files = unzipSync(base64ToBytes(COURT_LABEL_TEMPLATE_BASE64));
  const [zip, address, name] = courtLabelLines(c);
  let xml = strFromU8(files["word/document.xml"]);
  const texts = [...xml.matchAll(/<w:t(?: [^>]*)?>[^<]*<\/w:t>/g)];
  if (texts.length !== 3) throw new Error("雛形のWordの形式が想定と異なります");
  const replacements = [zip, address, name];
  let i = 0;
  xml = xml.replace(/<w:t(?: [^>]*)?>[^<]*<\/w:t>/g, () => `<w:t>${escapeXml(replacements[i++])}</w:t>`);
  files["word/document.xml"] = strToU8(xml);
  // [Content_Types].xml を先頭にして書き出す（Wordの慣例）
  const ordered: Record<string, Uint8Array> = {};
  ordered["[Content_Types].xml"] = files["[Content_Types].xml"];
  for (const k of Object.keys(files)) if (k !== "[Content_Types].xml") ordered[k] = files[k];
  return zipSync(ordered, { level: 6 });
}

export function downloadCourtLabel(c: Court) {
  const bytes = buildCourtLabelDocx(c);
  const blob = new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `送付先ラベル_${c.name}.docx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

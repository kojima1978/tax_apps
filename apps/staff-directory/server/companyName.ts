// 会社の略式名称。手で決めた略式名称があればそれ、空なら正式名称の法人格を略記にする
// （税理士法人○○ → （税）○○、○○株式会社 → ○○（株））。
// 自社グループには同じ名前の税理士法人と行政書士法人が並ぶので、法人格を外すのではなく略記で残して見分ける。

// 長いものを先に試す（「社会保険労務士法人」を「…法人」系の短い方で取り違えないように）
const CORPORATE_FORMS = ([
  ['特定非営利活動法人', '特非'],
  ['社会保険労務士法人', '社労'],
  ['土地家屋調査士法人', '土地'],
  ['一般社団法人', '一社'],
  ['一般財団法人', '一財'],
  ['公益社団法人', '公社'],
  ['公益財団法人', '公財'],
  ['行政書士法人', '行'],
  ['司法書士法人', '司'],
  ['税理士法人', '税'],
  ['弁護士法人', '弁'],
  ['社会福祉法人', '福'],
  ['監査法人', '監'],
  ['医療法人', '医'],
  ['学校法人', '学'],
  ['株式会社', '株'],
  ['有限会社', '有'],
  ['合同会社', '同'],
  ['合資会社', '資'],
  ['合名会社', '名'],
] as [string, string][]).sort((a, b) => b[0].length - a[0].length);

/** 正式名称の頭か末尾の法人格を（略記）に替える。法人格が無ければそのまま */
export function abbreviateCompanyName(name: string): string {
  const trimmed = name.trim();
  for (const [form, short] of CORPORATE_FORMS) {
    if (trimmed.startsWith(form) && trimmed.length > form.length) return `（${short}）${trimmed.slice(form.length).trim()}`;
    if (trimmed.endsWith(form) && trimmed.length > form.length) return `${trimmed.slice(0, -form.length).trim()}（${short}）`;
  }
  return trimmed;
}

/** 画面・各アプリに出す略式名称 */
export function companyDisplayShortName(name: string, customShortName: string): string {
  return customShortName.trim() || abbreviateCompanyName(name);
}

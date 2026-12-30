export type GuidelineBlock = { kind: 'title' | 'heading' | 'paragraph' | 'item'; text: string };

export const GUIDELINE_DEFAULT: GuidelineBlock[] = [
  {
    "kind": "title",
    "text": "相続対策の基本ガイドライン"
  },
  {
    "kind": "paragraph",
    "text": "税理士法人マスエージェントは、お客様の円滑な財産承継を支え、家族の絆を守るという重大な使命を担っています。この使命を果たすため、全社員は以下の行動規範およびルールを厳守します。"
  },
  {
    "kind": "heading",
    "text": "1. 相続対策の「3本の柱」と優先順位"
  },
  {
    "kind": "paragraph",
    "text": "相続対策は、単なる「節税」だけではありません。税理士法人マスエージェントでは、各分野の専門家が「3つの柱」に基づき、正しい順序でお客様にとっての最適解をご提案いたします。"
  },
  {
    "kind": "item",
    "text": "【最優先】「争族」対策（遺産争いの防止）\n「争族」を防ぐことは、家族の笑顔を守ること。法定相続の枠組みを超えて、お客様が「誰に、どのような想いを託したいか」を最優先にし、それを法的に守る遺言書の作成を支援します。"
  },
  {
    "kind": "item",
    "text": "【第2優先】「納税資金」対策\n相続税の支払いに追われ、大切な住まいや資産を手放すことは本望ではありません。生命保険の活用や資産の整理を通じて、残されたご家族が経済的に困ることのないよう、事前の準備を徹底します。"
  },
  {
    "kind": "item",
    "text": "【第3優先】「節税」対策（税額軽減）\n上記2つの対策を講じた上で取り組みます。単なる税負担の軽減にとどまらず、税務のプロフェッショナルとして、お客様一人ひとりの状況に合わせた最適解をご提案します。"
  },
  {
    "kind": "heading",
    "text": "2. 「全体最適」を実現するための5つの具体的施策"
  },
  {
    "kind": "paragraph",
    "text": "目先の効果に囚われる「部分最適」ではなく、ご家族全体の将来を見据えた「全体最適」の視点が不可欠です。"
  },
  {
    "kind": "item",
    "text": "現状把握（財産と相続人の確定） \n財産目録の作成だけでなく、「ご家族に対してどのような想いをお持ちか」をじっくりとお伺いします。そこがすべての対策の原点です。"
  },
  {
    "kind": "item",
    "text": "遺言書の作成　\n誰にどの財産を相続させるかを具体的に指定し、残された家族間の紛争（争族）を防ぎます。"
  },
  {
    "kind": "item",
    "text": "生命保険の提案　\n非課税枠/の活用に加え、万が一の際に家族へ「すぐに使える現金」を遺せます。また、受取人指定により誰にいくら遺すかも決められます。"
  },
  {
    "kind": "item",
    "text": "生前贈与の提案　\n暦年贈与などの制度を活用して計画的に財産を移転し、将来の課税対象となる財産を減らします。"
  },
  {
    "kind": "item",
    "text": "財産の組み換え　\nご家族が管理しやすく、将来にわたって価値を生み出し続ける形に財産を整え、次世代の負担を軽減します。"
  },
  {
    "kind": "heading",
    "text": "3. お客様のために"
  },
  {
    "kind": "paragraph",
    "text": "法律はあくまで「道具」であり、それ自体が目的ではありません。 私たちは法律を熟知し、駆使するプロフェッショナルとして、お客様の想いやご希望を叶えるための「最適解」をご提案します。"
  }
];
export type GuidelineMeta = {
  name: string;
  customer: string;
  date: string;
  contact: string;
};
export type GuidelineContent = { blocks: GuidelineBlock[]; meta: GuidelineMeta };
export type GuidelineKind = 'standard' | 'template' | 'customer';
export type GuidelineDocumentData = GuidelineContent & {
  id: string;
  kind: GuidelineKind;
  version: number;
  updatedAt: string | null;
};
export type GuidelineSummary = Omit<GuidelineDocumentData, 'blocks'>;
export type GuidelineRevision = GuidelineContent & { version: number; updatedAt: string | null };
export const EMPTY_GUIDELINE_META: GuidelineMeta = { name: '', customer: '', date: '', contact: '' };

export function validGuidelineBlocks(value: unknown): value is GuidelineBlock[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= 100 &&
    value[0]?.kind === 'title' && value.slice(1).every(block => ['heading', 'paragraph', 'item'].includes(block?.kind)) &&
    value.every(block => typeof block.text === 'string' && block.text.trim().length > 0 && block.text.length <= 3000) &&
    value.reduce((total, block) => total + block.text.length, 0) <= 20000;
}

export function validGuidelineMeta(value: unknown): value is GuidelineMeta {
  if (!value || typeof value !== 'object') return false;
  const meta = value as GuidelineMeta;
  return [meta.name, meta.customer, meta.contact].every(field => typeof field === 'string' && field.length <= 100 && !/[\r\n]/.test(field)) &&
    typeof meta.date === 'string' && (meta.date === '' || /^\d{4}-\d{2}-\d{2}$/.test(meta.date));
}

export function guidelineDetails(meta: GuidelineMeta): string {
  return [meta.customer && `お客様：${meta.customer}`, meta.date && `作成日：${meta.date}`, meta.contact && `担当者：${meta.contact}`].filter(Boolean).join('　　');
}

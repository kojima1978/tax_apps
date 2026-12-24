import type { CaseBody } from './schema';

/**
 * 付言事項の例文（SPEC 2.5）。お客様に見せて、伝えたいことを思い浮かべてもらうためのもの。
 * そのまま文案に入るので、「〇〇」のような埋め残しになる書き方はしない。1つの例文は1段落。
 */
export interface MessageExample { label: string; text: string }

/** 「妻花子」のような呼び方。姓は家族の中では書かない */
function familyName({ relationLabel, name }: { relationLabel: string; name: string }): string {
  const given = name.trim().split(/\s+/).at(-1) ?? '';
  return `${relationLabel}${given}`;
}

export function messageExamples(body: CaseBody): MessageExample[] {
  const living = body.persons.filter((person) => !person.deceased);
  const spouse = living.find((person) => person.relation === 'spouse' && person.name.trim() !== '');
  const children = living.filter((person) => person.relation === 'child').length;
  const thanks = [
    spouse ? `${familyName(spouse)}には、長い間そばで支えてもらい、心から感謝しています。` : 'これまで私を支えてくれた皆さんに、心から感謝しています。',
    children > 0 ? `${children > 1 ? '子どもたちがそれぞれ' : '子どもが'}元気に暮らしていることは、私の大きな喜びでした。` : '',
    'おかげで、よい人生を送ることができました。ありがとう。',
  ].join('');
  return [
    { label: '家族への感謝', text: thanks },
    { label: '分け方の理由', text: '財産の分け方は、それぞれのこれまでの暮らしと、これからの暮らしを考えて決めました。受け取る額に違いはありますが、皆を大切に思う気持ちに違いはありません。' },
    ...(spouse ? [{ label: '残される配偶者のこと', text: `${familyName(spouse)}には、これからも住み慣れた場所で安心して暮らしてほしいと願っています。皆で気にかけ、支えてあげてください。` }] : []),
    { label: 'お世話になったお礼', text: '通院や身の回りのことを、いつも気にかけて助けてくれたことを、とてもありがたく思っています。財産を少し多く渡すのは、その感謝の気持ちです。' },
    { label: '仕事を継ぐ人のこと', text: '仕事を引き継ぐ人が困らないように、必要な財産をまとめて渡すことにしました。ほかの皆も、この考えを分かって、力になってください。' },
    { label: '仲よく暮らす願い', text: '財産のことで争わず、困ったときは互いに助け合ってください。これからも仲よく暮らしてくれることが、私のいちばんの願いです。' },
    { label: '葬儀やお墓の希望', text: '葬儀は、家族と親しい人だけで静かに行ってください。お墓のことは皆で相談し、無理のない形で守ってもらえれば十分です。' },
    { label: '遺留分への願い', text: '私の考えを酌み、遺留分に関する請求をしないよう願っています。' },
  ];
}

export const MESSAGE_MAX = 5000;

export const hasExample = (text: string, example: string): boolean => text.split('\n').includes(example);

/** 例文を足す。もう入っていれば、その段落だけを外す。ほかの文には触らない */
export function toggleExample(text: string, example: string): string {
  if (hasExample(text, example)) return text.split('\n').filter((line) => line !== example).join('\n');
  const next = text.trim() === '' ? example : `${text.replace(/\n+$/, '')}\n${example}`;
  return next.length > MESSAGE_MAX ? text : next;
}

import type { ProposalAssetComparison } from '@/src/lib/proposals';

export function ProposalAssetTable({ titles, assets, printing = false }: { titles: string[]; assets: ProposalAssetComparison; printing?: boolean }) {
  return <table className={`proposal-assets ${printing ? '' : 'grid-table'}`}>
    <colgroup><col className="proposal-asset-name" /><col className="proposal-asset-value" />{titles.map((title) => <col key={title} />)}</colgroup>
    <thead>
      <tr><th scope="col">財産</th><th scope="col">評価額</th>{titles.map((title, column) => <th key={title} scope="col" className="proposal-title">{title}{printing && assets.common[column].length > 0 && <span className="proposal-common-reference">共通の割合は冒頭参照</span>}</th>)}</tr>
    </thead>
    <tbody>
      {assets.common.some((lines) => lines.length > 0) && <tr className="proposal-common"><th colSpan={2} scope="row">共通の受取人・割合</th>{assets.common.map((lines, column) => <td key={column}>{lines.length ? lines.map((line, index) => <span className="proposal-recipient-part" key={index}>{line}{index < lines.length - 1 ? '、' : ''}</span>) : '－'}</td>)}</tr>}
      {assets.groups.map((group) => <GroupRows key={group.id} group={group} columns={titles.length + 2} />)}
    </tbody>
  </table>;
}

function GroupRows({ group, columns }: { group: ProposalAssetComparison['groups'][number]; columns: number }) {
  return <>
    <tr className="proposal-asset-group"><th colSpan={columns} scope="rowgroup">{group.label}　{group.rows.length}件</th></tr>
    {group.rows.map((row) => <tr key={row.id} data-asset-id={row.id}>
      <th scope="row" title={row.label}>{row.label}</th><td className="num">{row.value}</td>
      {row.cells.map((lines, column) => <td key={column}>{lines.map((line, index) => <span className="proposal-recipient-part" key={index}>{line}{index < lines.length - 1 ? '、' : ''}</span>)}</td>)}
    </tr>)}
  </>;
}

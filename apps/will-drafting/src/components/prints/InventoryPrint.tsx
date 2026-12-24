import type { Composition } from '@/src/lib/compose';
import { paginateInventory } from '@/src/lib/inventory-pages';

/** 財産目録。遺言書にそのまま添えるので、「下書き」などの文字は載せない */
export function InventoryPrint({ composition, bodyPages }: { composition: Composition; bodyPages: number | null }) {
  const pages = paginateInventory(composition.inventory);
  return pages.map((page, index) => (
    <div key={index} className="inventory-page">
      <h1>財産目録</h1>
      <table>
        <colgroup><col style={{ width: '12mm' }} /><col /></colgroup>
        <tbody>
          {page.map((entry) => (
            <tr key={entry.number}>
              <td style={{ textAlign: 'center' }}>{entry.number}</td>
              <td>{entry.lines.map((line, row) => <p key={row} className="whitespace-pre-wrap">{line}</p>)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-auto flex items-end justify-between">
        <p className="w-[45mm]">{bodyPages === null ? '　　　／　　　' : `${bodyPages + index + 1}/${bodyPages + pages.length}`}</p>
        <p className="flex h-[14mm] w-[105mm] items-end border-b border-black pb-0.5"><span className="flex-1">署名</span><span>㊞</span></p>
      </div>
    </div>
  ));
}

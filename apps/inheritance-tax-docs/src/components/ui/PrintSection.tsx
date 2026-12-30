import { DOC_LIST_TYPE_LABELS, usesDeceasedName, type DocListType, type EditableDocumentList } from '@/constants';
import { LIST_NOTICES } from '@/constants/listNotices';
import { getContactLine, getFullAddress, useCompanyInfo } from '@/shared/staff-directory/company';

type PrintSectionProps = {
  documentList: EditableDocumentList;
  isTwoColumnPrint: boolean;
  hideSubmittedInPrint: boolean;
  currentDate: string;
  personInCharge: string;
  clientName: string;
  deceasedName: string;
  docListType: DocListType;
  targetYear: number;
  preview?: boolean;
};

function getPrintCategories(documentList: EditableDocumentList) {
  return documentList
    .filter(category => !category.isDisabled)
    .map(category => ({ ...category, documents: category.documents.filter(doc => !doc.excluded) }))
    .filter(category => category.documents.length > 0);
}

export function PrintSection({
  documentList, isTwoColumnPrint, hideSubmittedInPrint, currentDate, personInCharge,
  clientName, deceasedName, docListType, targetYear, preview = false,
}: PrintSectionProps) {
  const { company } = useCompanyInfo();
  const categories = getPrintCategories(documentList);
  const documents = categories.flatMap(category => category.documents);
  const hasRemaining = documents.some(doc => !doc.checked);
  const notices = LIST_NOTICES[docListType];

  return <article className={`customer-list-sheet ${preview ? 'customer-list-preview' : 'doc-list-print hidden print:block'} ${isTwoColumnPrint ? 'customer-list-compact' : ''}`}>
    <header className="customer-list-header">
      <div>
        <p className="customer-list-company">{company.name}</p>
        <h1>{DOC_LIST_TYPE_LABELS[docListType]} 必要書類リスト</h1>
        {docListType === 'income-tax' && <p className="customer-list-year">対象年度　{targetYear}年</p>}
        <div className="customer-list-names">
          {clientName && <p><span>ご依頼者</span> <strong>{clientName} 様</strong></p>}
          {deceasedName && usesDeceasedName(docListType) && <p><span>被相続人</span> <strong>{deceasedName} 様</strong></p>}
        </div>
      </div>
      <div className="customer-list-issuer">
        <p>発行日　{currentDate}</p>
        {personInCharge && <p>担当　{personInCharge}</p>}
        <p>{getContactLine(company)}</p>
      </div>
    </header>

    <div className="customer-list-notice">
      <strong>資料のご提出について</strong>
      <p>以下の書類をご準備の上、ご来所・ご郵送ください。「取得代行可」は弊社で代理取得が可能です。</p>
      <p>{notices.handling}</p>
    </div>

    <div className="customer-list-categories">
      {categories.map((category, catIndex) => {
        const visible = category.documents.map((doc, index) => ({ doc, number: index + 1 }))
          .filter(({ doc }) => !hideSubmittedInPrint || !doc.checked);
        if (!visible.length) return null;
        return <section key={category.id} className="customer-list-category">
          <h2><span className="customer-list-category-number">{String(catIndex + 1).padStart(2, '0')}</span><span>{category.name}</span><small>{visible.length} 件</small></h2>
          <ul className="customer-list-rows">
            {visible.map(({ doc, number }) => <li key={doc.id} className="customer-list-row">
              <div className={`customer-list-check ${doc.checked ? 'is-checked' : ''}`} aria-label={doc.checked ? '提出済み' : '未提出'}>{doc.checked ? '✓' : ''}</div>
              <span className="customer-list-number">{number}.</span>
              <div className="customer-list-body">
                <div className="customer-list-document-title">
                  <strong>{doc.name}</strong>
                  {doc.checked && <span className="customer-list-badge is-checked">提出済み</span>}
                  {doc.urgent && <span className="customer-list-badge is-urgent">優先</span>}
                  {doc.canDelegate && <span className="customer-list-badge">取得代行可</span>}
                </div>
                {doc.description && <p>{doc.description}</p>}
                {doc.howToGet && <p><span className="customer-list-how">取得方法</span> {doc.howToGet}</p>}
                {doc.specificNames.length > 0 && <ul className="customer-list-specific">
                  {doc.specificNames.map((item, index) => <li key={item.id}><span>{number}-{index + 1}</span>{item.text}</li>)}
                </ul>}
              </div>
            </li>)}
          </ul>
        </section>;
      })}
    </div>
    {(documents.length === 0 || (hideSubmittedInPrint && !hasRemaining)) && <p className="customer-list-empty">{documents.length ? '未提出の書類はありません。' : '対象書類はありません。'}</p>}

    <footer className="customer-list-footer">
      <div className="customer-list-cautions">
        <h2>ご留意事項</h2>
        {notices.printCautions.map(({ text, strong }) => <p key={text} className={strong ? 'customer-list-important' : undefined}>{text}</p>)}
      </div>
      <div className="customer-list-contact">
        <h2>お問い合わせ先</h2>
        <p className="font-bold">{company.name}</p>
        <p>{getFullAddress(company)}</p>
        <p>{getContactLine(company)}</p>
        {personInCharge && <p>担当　{personInCharge}</p>}
      </div>
    </footer>
  </article>;
}

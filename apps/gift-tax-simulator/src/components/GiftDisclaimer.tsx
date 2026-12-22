/** 贈与税・年数比較の結果に共通の注記 */
const GiftDisclaimer = () => (
    <p className="disclaimer-right gift-disclaimer">
        ※基礎控除110万円を含んで計算しています。<br />
        ※税額は国税庁の速算表に基づき、1回ごとに課税価格の1,000円未満と税額の100円未満を切り捨てています。<br />
        ※複数年分の贈与をあらかじめ約束した場合は、定期金に関する権利の贈与として扱われる場合があります。
    </p>
);

export default GiftDisclaimer;

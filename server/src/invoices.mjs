// 세금계산서 레코드. 국세청 전자세금계산서 필드 구조를 따른다.
// 실서비스에서는 발행 시 국세청 전송(또는 발행 대행사 API)이 필요하다.
// 지금은 장부 기록과 금액 계산(공급가액 = 결제액 / 1.1, 세액 10%)만 한다.

const OPERATOR = {
  regNo: '000-00-00000',
  name: '잠깐 운영사(예시)',
  ceo: '대표자(예시)',
  addr: '부산광역시 해운대구(예시)',
  bizType: '정보통신업',
  bizItem: '광고대행',
};

let seq = 0;

export function issueInvoice(state, { advertiser, amountKrw, orderId }) {
  const adv = typeof advertiser === 'string' ? advertiser.trim() : '';
  const amount = Math.round(Number(amountKrw));
  if (!adv) return { status: 400, body: { ok: false, error: '광고주가 필요합니다' } };
  if (!Number.isFinite(amount) || amount <= 0) return { status: 400, body: { ok: false, error: '금액이 올바르지 않습니다' } };
  const supply = Math.round(amount / 1.1);
  const tax = amount - supply;
  seq += 1;
  const invoice = {
    id: `inv-${Date.now()}-${seq}`,
    writtenDate: new Date().toISOString().slice(0, 10),
    supplier: { ...OPERATOR },
    buyer: { regNo: '(광고주 사업자번호 입력 필요)', name: adv },
    supplyAmount: supply,
    tax,
    totalAmount: amount,
    itemName: 'AI 생성 시간 광고 집행',
    orderId: orderId || null,
    status: '발행(모의)',
    ts: Date.now(),
  };
  const invoices = [...(state.invoices || []), invoice];
  return {
    state: { ...state, invoices },
    status: 200,
    body: { ok: true, invoice },
  };
}

export function listInvoices(state) {
  return { ok: true, invoices: state.invoices || [] };
}

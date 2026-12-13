// 결제 어댑터. 지금은 모의 PG — 실서비스에서는 토스페이먼츠 승인 호출로 교체한다.
// 교체 지점: createPg().charge 하나. 카드·계좌 모두 같은 인터페이스.
// 시크릿 키는 서버 환경변수로만 읽고, 브라우저는 이 서버의 라우트만 호출한다.

let seq = 0;

export function createPg() {
  return {
    name: 'mock-pg',
    async charge({ amountKrw, method, orderId }) {
      const amount = Number(amountKrw);
      if (!Number.isFinite(amount) || amount <= 0) throw Object.assign(new Error('금액이 올바르지 않습니다'), { status: 400 });
      if (!['card', 'account'].includes(method)) throw Object.assign(new Error('method는 card 또는 account 입니다'), { status: 400 });
      seq += 1;
      return {
        ok: true,
        orderId: orderId || `order-${Date.now()}-${seq}`,
        txId: `mockpg-${Date.now()}-${seq}`,
        amountKrw: Math.round(amount),
        method,
        approvedAt: new Date().toISOString(),
      };
    },
  };
}

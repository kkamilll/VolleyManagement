import { beforeEach, describe, expect, it } from 'vitest';
import { call, DEMO, loginAs, logout } from '../helpers/api';
import { GET as listFees } from '@/app/api/fees/route';
import { POST as pay } from '@/app/api/fees/pay/route';

// W seedzie: pay_3 (fee_1, 120 zł) i pay_7 (fee_2, 50 zł) należą do zawodnik@volley.pl,
// pay_4 do innego zawodnika, pay_1 jest już opłacone.

beforeEach(() => logout());

describe('POST /api/fees/pay', () => {
  it('requires a session', async () => {
    expect((await call(pay, { body: { paymentId: 'pay_3', method: 'GOTOWKA' } })).status).toBe(401);
  });

  it('validates the BLIK code and payment method', async () => {
    await loginAs(DEMO.player);
    expect((await call(pay, { body: { paymentId: 'pay_3', method: 'BLIK', blikCode: '123' } })).status).toBe(400);
    expect((await call(pay, { body: { paymentId: 'pay_3', method: 'BITCOIN' } })).status).toBe(400);
    expect((await call(pay, { body: { paymentId: 'missing', method: 'GOTOWKA' } })).status).toBe(404);
  });

  it("does not let a player pay someone else's fee", async () => {
    await loginAs(DEMO.player);
    const res = await call(pay, { body: { paymentId: 'pay_4', method: 'GOTOWKA' } });
    expect(res.status).toBe(403);
  });

  it('does not let a player underpay', async () => {
    await loginAs(DEMO.player);
    const res = await call(pay, { body: { paymentId: 'pay_3', method: 'GOTOWKA', customAmount: 20 } });
    expect(res.status).toBe(400);
  });

  it('marks the payment as paid but awaiting manager verification', async () => {
    await loginAs(DEMO.player);
    const res = await call(pay, { body: { paymentId: 'pay_3', method: 'BLIK', blikCode: '123 456' } });

    expect(res.status).toBe(200);
    const fees = await call(listFees);
    const payment = fees.body.payments.find((p: { id: string }) => p.id === 'pay_3');
    expect(payment).toMatchObject({ status: 'OPLACONE', paymentMethod: 'BLIK', verifiedByManager: false });
    expect(payment.transactionId).toMatch(/^BLK-\d{6}$/);
  });

  it('records an overpayment and adds it to the treasury', async () => {
    await loginAs(DEMO.player);
    const before = (await call(listFees)).body.treasury.totalOverpayments;

    const res = await call(pay, { body: { paymentId: 'pay_7', method: 'PRZELEW', customAmount: 65.5 } });
    expect(res.status).toBe(200);

    const after = await call(listFees);
    expect(after.body.payments.find((p: { id: string }) => p.id === 'pay_7')).toMatchObject({ amount: 65.5, overpayment: 15.5 });
    expect(after.body.treasury.totalOverpayments).toBeCloseTo(before + 15.5);
  });

  it('refuses to pay the same fee twice', async () => {
    await loginAs(DEMO.player);
    const res = await call(pay, { body: { paymentId: 'pay_3', method: 'GOTOWKA' } });
    expect(res.status).toBe(400);
  });

  it('lets a manager settle any fee, including a lower custom amount', async () => {
    await loginAs(DEMO.manager);
    const res = await call(pay, { body: { paymentId: 'pay_4', method: 'GOTOWKA', customAmount: 60 } });
    expect(res.status).toBe(200);

    const payment = (await call(listFees)).body.payments.find((p: { id: string }) => p.id === 'pay_4');
    expect(payment).toMatchObject({ status: 'OPLACONE', amount: 60, verifiedByManager: true });
  });

  it('blocks payments in archived-season (read-only) mode', async () => {
    await loginAs(DEMO.manager);
    const res = await call(pay, {
      body: { paymentId: 'pay_5', method: 'GOTOWKA' },
      headers: { 'x-season-id': 'season_123' },
    });
    expect(res.status).toBe(403);
  });
});

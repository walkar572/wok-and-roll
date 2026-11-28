const { test, expect } = require('@playwright/test');
const { apiBaseUrl, placeOrderToPay } = require('../helpers/paymentOrder');

// The demo payment of an order (contract §3.22): no money moves; the test cards decide.

const card = (cardNumber) => ({ cardholder: 'QA Payment Guest', cardNumber, expiry: '12/30', cvc: '123' });
const pay = (request, orderNumber, body) =>
  request.post(apiBaseUrl + '/api/v1/orders/' + orderNumber + '/payment', { data: body });

test.describe('payment API', () => {
  test('a new order is unpaid; the test card pays it once and only its end is shown', async ({ request }) => {
    const order = await placeOrderToPay(request);
    expect(order.payment).toEqual({ status: 'UNPAID', paidAt: null, cardBrand: null, cardLast4: null });

    const response = await pay(request, order.orderNumber, card('4242 4242 4242 4242'));
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      orderNumber: order.orderNumber,
      paymentStatus: 'PAID',
      cardBrand: 'VISA',
      cardLast4: '4242',
      amount: order.total,
      currency: 'UZS',
    });
    expect(body.paidAt).toBeTruthy();
    expect(JSON.stringify(body)).not.toContain('4242424242424242');

    const again = await pay(request, order.orderNumber, card('4242 4242 4242 4242'));
    expect(again.status()).toBe(409);
    expect((await again.json()).code).toBe('ALREADY_PAID');
  });

  test('the declined test card is 402 and another card can pay after it', async ({ request }) => {
    const order = await placeOrderToPay(request);
    const declined = await pay(request, order.orderNumber, card('4000 0000 0000 0002'));
    expect(declined.status()).toBe(402);
    expect((await declined.json()).code).toBe('PAYMENT_DECLINED');

    const paid = await pay(request, order.orderNumber, card('5555 5555 5555 4444'));
    expect(paid.status()).toBe(200);
    expect((await paid.json()).cardBrand).toBe('MASTERCARD');
  });

  test('a card that is not valid is 400 with the field of every problem', async ({ request }) => {
    const order = await placeOrderToPay(request);
    const response = await pay(request, order.orderNumber, {
      cardholder: 'Q',
      cardNumber: '4111 1111 1111 1111',
      expiry: '13/30',
      cvc: '1',
    });
    expect(response.status()).toBe(400);
    const error = await response.json();
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(error.fields)).toEqual(expect.arrayContaining(['cardholder']));

    const card400 = await pay(request, order.orderNumber, { ...card('4111 1111 1111 1111'), expiry: '13/30', cvc: '1' });
    expect(card400.status()).toBe(400);
    expect(Object.keys((await card400.json()).fields).sort()).toEqual(['cardNumber', 'cvc', 'expiry']);
  });

  test('an unknown order is 404 and the payment is public', async ({ request }) => {
    const response = await pay(request, 'WR-00000000', card('4242 4242 4242 4242'));
    expect(response.status()).toBe(404);
    expect((await response.json()).code).toBe('NOT_FOUND');
  });
});

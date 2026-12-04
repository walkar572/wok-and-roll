import { useId, useState, type FormEvent } from 'react';
import { useI18n } from '../../i18n';
import {
  ApiRequestError,
  formatPrice,
  payOrder,
  type OrderPayment,
  type OrderResponse,
  type PaymentCard,
} from '../../services/api';
import { apiCodeMessage, apiFieldMessage } from '../../services/apiMessages';
import { formatDateTime } from '../../utils/dates';
import { Button } from '../common';

type Field = keyof PaymentCard;
const FIELDS: Field[] = ['cardholder', 'cardNumber', 'expiry', 'cvc'];
const EMPTY: PaymentCard = { cardholder: '', cardNumber: '', expiry: '', cvc: '' };

/** "Visa •••• 4242, 28 Nov 2026, 14:05". */
export function PaidWith({ payment }: { payment: OrderPayment }) {
  const { t } = useI18n();
  const brand =
    payment.cardBrand === 'MASTERCARD'
      ? 'Mastercard'
      : payment.cardBrand === 'VISA'
        ? 'Visa'
        : t('payment.card');
  return (
    <>
      {t('payment.paidWith', { brand, last4: payment.cardLast4 ?? '' })}
      {payment.paidAt ? `, ${formatDateTime(payment.paidAt)}` : ''}
    </>
  );
}

/**
 * The online payment of an order (contract §3.22): a demo provider, no money moves. A paid order
 * shows the card it was paid with; a NEW or CONFIRMED order that is not paid gets the card form; a
 * done or cancelled one shows nothing. The card goes to the server once and is not kept anywhere.
 */
export function PaymentPanel({
  order,
  onPaid,
}: {
  order: OrderResponse;
  onPaid: (payment: OrderPayment) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const [card, setCard] = useState<PaymentCard>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string>();
  const [paying, setPaying] = useState(false);

  if (order.payment.status === 'PAID') {
    return (
      <section className="payment-panel payment-panel--paid" aria-label={t('payment.label')}>
        <p className="payment-panel__paid">
          <strong>{t('payment.paid')}</strong> <PaidWith payment={order.payment} />
        </p>
      </section>
    );
  }
  if (order.status !== 'NEW' && order.status !== 'CONFIRMED') return null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPaying(true);
    setFormError(undefined);
    setErrors({});
    try {
      const payment = await payOrder(order.orderNumber, card);
      setCard(EMPTY);
      onPaid(payment);
    } catch (error) {
      if (error instanceof ApiRequestError && Object.keys(error.fields).length > 0) {
        const next: Partial<Record<Field, string>> = {};
        for (const [field, message] of Object.entries(error.fields)) {
          if ((FIELDS as string[]).includes(field)) {
            next[field as Field] = apiFieldMessage(field, message, error.code);
          }
        }
        setErrors(next);
        // the first field with a problem gets the focus
        const first = FIELDS.find((field) => next[field]);
        if (first) document.getElementById(`${id}-${first}`)?.focus();
      } else if (error instanceof ApiRequestError) {
        setFormError(apiCodeMessage(error.code) ?? error.message);
      } else {
        setFormError(t('payment.fallback'));
      }
    } finally {
      setPaying(false);
    }
  }

  function input(field: Field, autoComplete: string, extra: Record<string, string | number> = {}) {
    const error = errors[field];
    return (
      <div className={`input payment-panel__${field}`}>
        <label className="input__label" htmlFor={`${id}-${field}`}>
          {t(`payment.${field}`)}
        </label>
        <input
          className="input__control"
          id={`${id}-${field}`}
          name={field}
          autoComplete={autoComplete}
          value={card[field]}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? `${id}-${field}-error` : undefined}
          onChange={(event) => setCard((current) => ({ ...current, [field]: event.target.value }))}
          {...extra}
        />
        {error && (
          <span id={`${id}-${field}-error`} className="input__message input__message--error">
            {error}
          </span>
        )}
      </div>
    );
  }

  return (
    <section className="payment-panel" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{t('payment.title')}</h2>
      <p className="payment-panel__demo">{t('payment.demo')}</p>
      {formError && (
        <p className="message message--error" role="alert">
          {formError}
        </p>
      )}
      <form className="payment-panel__form" noValidate onSubmit={submit}>
        {input('cardholder', 'cc-name', { maxLength: 100 })}
        {input('cardNumber', 'cc-number', {
          inputMode: 'numeric',
          maxLength: 23,
          placeholder: '4242 4242 4242 4242',
        })}
        <div className="payment-panel__row">
          {input('expiry', 'cc-exp', { inputMode: 'numeric', maxLength: 7, placeholder: 'MM/YY' })}
          {input('cvc', 'cc-csc', { inputMode: 'numeric', maxLength: 4, placeholder: '123' })}
        </div>
        <Button type="submit" size="large" disabled={paying}>
          {paying
            ? t('payment.paying')
            : t('payment.pay', { amount: formatPrice(order.total, order.currency) })}
        </Button>
      </form>
      <p className="payment-panel__later">
        {order.scenario === 'PICKUP' ? t('payment.laterPickup') : t('payment.laterDelivery')}
      </p>
    </section>
  );
}

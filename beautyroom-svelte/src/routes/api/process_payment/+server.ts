import { json } from '@sveltejs/kit';
import fs from 'node:fs';
import { SERVICES } from '$lib/config';
import {
  isValidCPF,
  isValidEmail,
  resolveValidServiceIds,
  sanitizeText
} from '$lib/security';
import type { RequestHandler } from './$types';

const DOCKER_SECRET_PATH = '/run/secrets/mp_access_token';

function readMercadoPagoToken(): string {
  try {
    if (fs.existsSync(DOCKER_SECRET_PATH)) {
      const secretVal = fs.readFileSync(DOCKER_SECRET_PATH, 'utf8').trim();
      if (secretVal) return secretVal;
    }
  } catch {
    // Fallback silencioso para variável de ambiente em dev local
  }
  return (
    (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
      ?.MP_ACCESS_TOKEN?.trim() || ''
  );
}

export const POST: RequestHandler = async ({ request }) => {
  const MP_ACCESS_TOKEN = readMercadoPagoToken();

  if (!MP_ACCESS_TOKEN) {
    return json(
      { error: 'Gateway de pagamento temporariamente indisponível. Utilize o PIX.' },
      { status: 503 }
    );
  }

  try {
    const body = await request.json();
    const {
      paymentMethod,
      serviceIds,
      token,
      installments,
      paymentMethodId,
      issuerId,
      payer
    } = body ?? {};

    // 1. Validação de método de pagamento (whitelist estrita)
    if (paymentMethod !== 'card' && paymentMethod !== 'pix') {
      return json({ error: 'Método de pagamento inválido.' }, { status: 400 });
    }

    // 2. Anti Price-Tampering: recalcula o valor do sinal (30%) exclusivamente no servidor
    const validIds = resolveValidServiceIds(serviceIds);
    if (validIds.length === 0) {
      return json({ error: 'Nenhum procedimento válido foi informado.' }, { status: 400 });
    }

    const selectedServices = validIds.map((id) => SERVICES[id]);
    const authoritativeAmount = Number(
      selectedServices.reduce((acc, s) => acc + s.sinal, 0).toFixed(2)
    );
    const authoritativeDescription = sanitizeText(
      `Sinal Beauty Room - ${selectedServices.map((s) => s.name).join(' + ')}`,
      160
    );

    if (authoritativeAmount <= 0 || authoritativeAmount > 5000) {
      return json({ error: 'Valor da transação fora dos limites permitidos.' }, { status: 400 });
    }

    // 3. Validação rigorosa dos dados do pagador
    const payerEmail = sanitizeText(payer?.email, 100).toLowerCase();
    const payerFirstName = sanitizeText(payer?.firstName, 40) || 'Cliente';
    const payerLastName = sanitizeText(payer?.lastName, 40) || 'Beauty Room';
    const cpfDigits = String(payer?.identification?.number || '').replace(/\D/g, '');

    if (!isValidEmail(payerEmail)) {
      return json({ error: 'E-mail do pagador inválido.' }, { status: 400 });
    }
    if (!isValidCPF(cpfDigits)) {
      return json({ error: 'CPF do pagador inválido.' }, { status: 400 });
    }

    const paymentPayload: Record<string, unknown> = {
      transaction_amount: authoritativeAmount,
      description: authoritativeDescription,
      payer: {
        email: payerEmail,
        first_name: payerFirstName,
        last_name: payerLastName,
        identification: {
          type: 'CPF',
          number: cpfDigits
        }
      }
    };

    if (paymentMethod === 'card') {
      if (typeof token !== 'string' || !/^[a-zA-Z0-9_-]{8,128}$/.test(token)) {
        return json({ error: 'Token do cartão inválido ou ausente.' }, { status: 400 });
      }
      const parsedInstallments = Number(installments);
      if (
        !Number.isInteger(parsedInstallments) ||
        parsedInstallments < 1 ||
        parsedInstallments > 12
      ) {
        return json({ error: 'Número de parcelas inválido.' }, { status: 400 });
      }
      if (
        typeof paymentMethodId !== 'string' ||
        !/^[a-z0-9_]{2,30}$/i.test(paymentMethodId)
      ) {
        return json({ error: 'Bandeira do cartão inválida.' }, { status: 400 });
      }

      paymentPayload.token = token;
      paymentPayload.installments = parsedInstallments;
      paymentPayload.payment_method_id = paymentMethodId;
      if (issuerId && /^\d{1,12}$/.test(String(issuerId))) {
        paymentPayload.issuer_id = String(issuerId);
      }
    } else {
      paymentPayload.payment_method_id = 'pix';
    }

    const idempotencyKey =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;

    const mpRes = await fetch('https://api.mercadopago.com/v1/payments', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${MP_ACCESS_TOKEN}`,
        'X-Idempotency-Key': idempotencyKey
      },
      body: JSON.stringify(paymentPayload)
    });

    const paymentData = await mpRes.json();

    if (!mpRes.ok) {
      return json(
        {
          error: 'Pagamento não autorizado. Verifique os dados informados ou tente via PIX.'
        },
        { status: mpRes.status >= 400 && mpRes.status < 500 ? 400 : 502 }
      );
    }

    return json({
      id: paymentData.id,
      status: paymentData.status,
      status_detail: paymentData.status_detail,
      payment_method_id: paymentData.payment_method_id,
      transaction_amount: paymentData.transaction_amount
    });
  } catch {
    return json({ error: 'Erro interno ao processar pagamento.' }, { status: 500 });
  }
};

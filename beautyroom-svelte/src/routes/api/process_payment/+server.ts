import { json } from '@sveltejs/kit';
import fs from 'node:fs';
import { SERVICES } from '$lib/config';
import {
  isValidCPF,
  isValidEmail,
  resolveValidServiceIds,
  sanitizeText
} from '$lib/security';
import { registrarLog, reportarErro } from '$lib/server/glitchtip';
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

const REJECTION_MESSAGES: Record<string, string> = {
  cc_rejected_bad_filled_card_number: 'Número do cartão incorreto. Revise os dígitos informados.',
  cc_rejected_bad_filled_date: 'Data de validade do cartão incorreta.',
  cc_rejected_bad_filled_security_code: 'Código de segurança (CVV) incorreto.',
  cc_rejected_bad_filled_other: 'Verifique os dados do cartão preenchidos.',
  cc_rejected_insufficient_amount: 'Saldo ou limite insuficiente no cartão.',
  cc_rejected_call_for_authorize: 'Autorize o pagamento junto ao seu banco emissor ou tente via PIX.',
  cc_rejected_card_disabled: 'Cartão desativado para compras online. Contate seu banco ou use PIX.',
  cc_rejected_high_risk: 'Pagamento recusado por segurança. Tente outro cartão ou finalize via PIX.',
  cc_rejected_max_attempts: 'Limite de tentativas atingido para este cartão. Utilize outro cartão ou PIX.',
  cc_rejected_duplicated_payment: 'Já existe um pagamento idêntico recente para este valor.',
  cc_rejected_invalid_installments: 'Quantidade de parcelas não permitida para este cartão.'
};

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
      deviceId,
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

    const mpHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${MP_ACCESS_TOKEN}`,
      'X-Idempotency-Key': idempotencyKey
    };

    if (typeof deviceId === 'string' && /^[a-zA-Z0-9._:-]{6,128}$/.test(deviceId.trim())) {
      mpHeaders['X-meli-session-id'] = deviceId.trim();
    }

    registrarLog('info', `Iniciando pagamento ${paymentMethod} (${selectedServices.length} procedimento(s), R$ ${authoritativeAmount.toFixed(2)})`, {
      categoria: 'pagamento',
      evento: 'pagamento_inicio',
      metodo: paymentMethod,
      qtd_servicos: selectedServices.length,
      valor: authoritativeAmount
    });

    const mpRes = await fetch('https://api.mercadopago.com/v1/payments', {
      method: 'POST',
      headers: mpHeaders,
      body: JSON.stringify(paymentPayload)
    });

    const paymentData = await mpRes.json();

    if (!mpRes.ok) {
      const causeCodes = Array.isArray(paymentData?.cause)
        ? paymentData.cause.map((c: { code?: unknown }) => c?.code).filter(Boolean)
        : [];
      registrarLog('warn', `Erro API Mercado Pago HTTP ${mpRes.status}`, {
        categoria: 'pagamento',
        evento: 'pagamento_erro_api',
        mp_http_status: mpRes.status,
        mp_error: String(paymentData?.error || ''),
        mp_causes: causeCodes.join(',')
      });
      return json(
        {
          error: 'Pagamento não autorizado. Verifique os dados informados ou tente via PIX.'
        },
        { status: mpRes.status >= 400 && mpRes.status < 500 ? 400 : 502 }
      );
    }

    if (paymentData.status === 'rejected') {
      const detail = String(paymentData.status_detail || '');
      registrarLog('warn', `Pagamento recusado (${detail || 'sem_detalhe'})`, {
        categoria: 'pagamento',
        evento: 'pagamento_recusado',
        mp_payment_id: String(paymentData.id || ''),
        status_detail: detail,
        payment_method_id: String(paymentData.payment_method_id || '')
      });
      return json({
        id: paymentData.id,
        status: paymentData.status,
        status_detail: detail,
        payment_method_id: paymentData.payment_method_id,
        transaction_amount: paymentData.transaction_amount,
        error:
          REJECTION_MESSAGES[detail] ||
          'Pagamento recusado pelo banco emissor. Tente outro cartão ou finalize via PIX.'
      });
    }

    registrarLog('info', `Pagamento processado com status=${paymentData.status}`, {
      categoria: 'pagamento',
      evento: 'pagamento_ok',
      mp_payment_id: String(paymentData.id || ''),
      status: String(paymentData.status || ''),
      payment_method_id: String(paymentData.payment_method_id || ''),
      valor: authoritativeAmount
    });

    return json({
      id: paymentData.id,
      status: paymentData.status,
      status_detail: paymentData.status_detail,
      payment_method_id: paymentData.payment_method_id,
      transaction_amount: paymentData.transaction_amount
    });
  } catch (err) {
    reportarErro(err, { origem: 'server', metodo: 'POST', rota: '/api/process_payment', status: 500 });
    return json({ error: 'Erro interno ao processar pagamento.' }, { status: 500 });
  }
};

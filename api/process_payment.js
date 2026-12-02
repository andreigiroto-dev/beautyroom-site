/**
 * Vercel Serverless Function: /api/process_payment.js
 * Processamento Seguro de Pagamento via API Mercado Pago (Checkout Transparente)
 *
 * Medidas de Cibersegurança aplicadas:
 *  - Preço e descrição calculados exclusivamente no servidor (Anti Price-Tampering)
 *  - Sem credenciais hardcoded (exige MP_ACCESS_TOKEN via variável de ambiente)
 *  - Validação rigorosa de CPF (Módulo 11), e-mail, parcelas e token
 *  - CORS restrito a origens confiáveis
 *  - Chave de idempotência criptográfica (crypto.randomUUID)
 */

import crypto from 'crypto';

const SERVER_SERVICES = {
  'cilios-tradicionais': { name: 'Cílios Tradicionais e Tendências', sinal: 42.0 },
  'cilios-express': { name: 'Cílios Express', sinal: 30.0 },
  'cilios-manutencao': { name: 'Manutenção de Cílios', sinal: 27.0 },
  'cilios-lash-lifting': { name: 'Lash Lifting', sinal: 36.0 },
  'sobrancelha-design': { name: 'Design de Sobrancelha', sinal: 10.5 },
  'sobrancelha-henna': { name: 'Design + Henna', sinal: 18.0 },
  'sobrancelha-reconstrucao': { name: 'Reconstrução de Sobrancelha', sinal: 27.0 },
  'sobrancelha-brow-lamination': { name: 'Brow Lamination', sinal: 36.0 },
  'sobrancelha-micropigmentacao': { name: 'Micropigmentação de Sobrancelha', sinal: 87.0 },
  'labios-spa-lips': { name: 'Spa Lips', sinal: 9.0 },
  'labios-buco': { name: 'Buço', sinal: 6.0 },
  'labios-hidracolor': { name: 'Hidracolor', sinal: 27.0 },
  'labios-micropigmentacao': { name: 'Micropigmentação Labial', sinal: 87.0 },
  'combo-cilios-sobrancelhas': { name: 'Combo Cílios + Sobrancelhas', sinal: 54.0 }
};

function sanitizeText(input, maxLength = 120) {
  if (typeof input !== 'string') return '';
  return input.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, maxLength);
}

function isValidCPF(rawCpf) {
  const cpf = String(rawCpf || '').replace(/\D/g, '');
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += parseInt(cpf.charAt(i), 10) * (10 - i);
  let rem = (sum * 10) % 11;
  if (rem === 10 || rem === 11) rem = 0;
  if (rem !== parseInt(cpf.charAt(9), 10)) return false;
  sum = 0;
  for (let i = 0; i < 10; i++) sum += parseInt(cpf.charAt(i), 10) * (11 - i);
  rem = (sum * 10) % 11;
  if (rem === 10 || rem === 11) rem = 0;
  return rem === parseInt(cpf.charAt(10), 10);
}

function isValidEmail(email) {
  return typeof email === 'string' && email.length >= 5 && email.length <= 100 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function isAllowedOrigin(origin, host) {
  if (!origin) return true; // requisições same-origin sem cabeçalho Origin
  try {
    const parsed = new URL(origin);
    if (host && parsed.host === host) return true;
    return parsed.hostname.endsWith('.vercel.app') && parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export default async function handler(req, res) {
  const origin = req.headers.origin;
  const host = req.headers.host;

  if (origin && isAllowedOrigin(origin, host)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido. Utilize POST.' });
  }

  if (origin && !isAllowedOrigin(origin, host)) {
    return res.status(403).json({ error: 'Origem não autorizada.' });
  }

  const MP_ACCESS_TOKEN = process.env.MP_ACCESS_TOKEN;

  if (!MP_ACCESS_TOKEN) {
    return res.status(503).json({
      error: 'Gateway de pagamento temporariamente indisponível. Utilize o PIX.'
    });
  }

  try {
    const {
      paymentMethod,
      serviceIds,
      token,
      installments,
      paymentMethodId,
      issuerId,
      payer
    } = req.body || {};

    if (paymentMethod !== 'card' && paymentMethod !== 'pix') {
      return res.status(400).json({ error: 'Método de pagamento inválido.' });
    }

    const validIds = Array.isArray(serviceIds)
      ? Array.from(new Set(serviceIds.filter((id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(SERVER_SERVICES, id)))).slice(0, 10)
      : [];

    if (validIds.length === 0) {
      return res.status(400).json({ error: 'Nenhum procedimento válido foi informado.' });
    }

    const selectedServices = validIds.map((id) => SERVER_SERVICES[id]);
    const authoritativeAmount = Number(
      selectedServices.reduce((acc, s) => acc + s.sinal, 0).toFixed(2)
    );
    const authoritativeDescription = sanitizeText(
      `Sinal Beauty Room - ${selectedServices.map((s) => s.name).join(' + ')}`,
      160
    );

    const payerEmail = sanitizeText(payer?.email, 100).toLowerCase();
    const payerFirstName = sanitizeText(payer?.firstName, 40) || 'Cliente';
    const payerLastName = sanitizeText(payer?.lastName, 40) || 'Beauty Room';
    const cpfDigits = String(payer?.identification?.number || '').replace(/\D/g, '');

    if (!isValidEmail(payerEmail)) {
      return res.status(400).json({ error: 'E-mail do pagador inválido.' });
    }
    if (!isValidCPF(cpfDigits)) {
      return res.status(400).json({ error: 'CPF do pagador inválido.' });
    }

    const paymentPayload = {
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
        return res.status(400).json({ error: 'Token do cartão inválido ou ausente.' });
      }
      const parsedInstallments = Number(installments);
      if (!Number.isInteger(parsedInstallments) || parsedInstallments < 1 || parsedInstallments > 12) {
        return res.status(400).json({ error: 'Número de parcelas inválido.' });
      }
      if (typeof paymentMethodId !== 'string' || !/^[a-z0-9_]{2,30}$/i.test(paymentMethodId)) {
        return res.status(400).json({ error: 'Bandeira do cartão inválida.' });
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

    const mpResponse = await fetch('https://api.mercadopago.com/v1/payments', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${MP_ACCESS_TOKEN}`,
        'X-Idempotency-Key': crypto.randomUUID()
      },
      body: JSON.stringify(paymentPayload)
    });

    const paymentData = await mpResponse.json();

    if (!mpResponse.ok) {
      return res.status(mpResponse.status >= 400 && mpResponse.status < 500 ? 400 : 502).json({
        error: 'Pagamento não autorizado. Verifique os dados informados ou tente via PIX.'
      });
    }

    return res.status(200).json({
      id: paymentData.id,
      status: paymentData.status,
      status_detail: paymentData.status_detail,
      payment_method_id: paymentData.payment_method_id,
      payment_type_id: paymentData.payment_type_id,
      transaction_amount: paymentData.transaction_amount
    });
  } catch {
    return res.status(500).json({ error: 'Erro interno no servidor ao processar pagamento.' });
  }
}

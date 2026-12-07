import { json } from '@sveltejs/kit';
import { isValidCPF, isValidEmail, isValidPhoneBR, sanitizeText } from '$lib/security';
import {
  checkRateLimit,
  createSession,
  hashPassword,
  normalizePhoneBR,
  serializeClient
} from '$lib/server/auth';
import { DatabaseUnavailableError, getCollections, getLoyaltySettings } from '$lib/server/db';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, cookies, getClientAddress }) => {
  const ip = getClientAddress();
  if (!checkRateLimit(`register:${ip}`, 10, 15 * 60 * 1000)) {
    return json(
      { error: 'Muitas tentativas de cadastro. Aguarde alguns minutos e tente novamente.' },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const name = sanitizeText(body?.name, 80);
    const email = sanitizeText(body?.email, 100).toLowerCase();
    const phone = normalizePhoneBR(body?.phone);
    const password = typeof body?.password === 'string' ? body.password : '';
    const cpfRaw = String(body?.cpf || '').replace(/\D/g, '');

    if (name.length < 3) {
      return json({ error: 'Informe seu nome completo (mínimo 3 caracteres).' }, { status: 400 });
    }
    if (!isValidEmail(email)) {
      return json({ error: 'Informe um e-mail válido.' }, { status: 400 });
    }
    if (!isValidPhoneBR(phone)) {
      return json({ error: 'Informe um WhatsApp válido com DDD.' }, { status: 400 });
    }
    if (password.length < 8 || password.length > 128) {
      return json({ error: 'A senha deve ter entre 8 e 128 caracteres.' }, { status: 400 });
    }
    if (cpfRaw && !isValidCPF(cpfRaw)) {
      return json({ error: 'CPF inválido. Deixe em branco ou informe um CPF válido.' }, { status: 400 });
    }

    const { users } = await getCollections();
    const existingByEmail = await users.findOne({ email });
    if (existingByEmail) {
      return json(
        { error: 'Já existe uma conta cadastrada com este e-mail. Tente fazer login.' },
        { status: 409 }
      );
    }

    const existingByPhone = await users.findOne({ phone });
    const now = new Date();
    const passwordHash = await hashPassword(password);

    // Se a profissional já havia lançado pontos para esse WhatsApp no estúdio (conta sem senha ainda),
    // vincula o cadastro da cliente preservando TODOS os pontos e histórico já acumulados!
    if (existingByPhone && existingByPhone._id) {
      if (existingByPhone.passwordHash) {
        return json(
          { error: 'Já existe uma conta cadastrada com este WhatsApp. Tente fazer login.' },
          { status: 409 }
        );
      }

      const claimed = await users.findOneAndUpdate(
        { _id: existingByPhone._id, passwordHash: '' },
        {
          $set: {
            name,
            email,
            cpf: cpfRaw || existingByPhone.cpf || '',
            passwordHash,
            updatedAt: now,
            lastLoginAt: now
          }
        },
        { returnDocument: 'after' }
      );

      if (!claimed) {
        return json(
          { error: 'Já existe uma conta cadastrada com este WhatsApp. Tente fazer login.' },
          { status: 409 }
        );
      }

      await createSession(cookies, 'client', claimed._id);
      const settings = await getLoyaltySettings();

      return json(
        {
          claimedPoints: claimed.pointsBalance ?? 0,
          user: serializeClient(claimed),
          settings: {
            pointsPerReward: settings.pointsPerReward,
            rewardTitle: settings.rewardTitle,
            rewardDescription: settings.rewardDescription,
            isActive: settings.isActive
          }
        },
        { status: 201 }
      );
    }

    const newUser = {
      name,
      email,
      phone,
      cpf: cpfRaw || '',
      passwordHash,
      pointsBalance: 0,
      lifetimePoints: 0,
      rewardsRedeemed: 0,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now
    };

    const insertRes = await users.insertOne(newUser);
    await createSession(cookies, 'client', insertRes.insertedId);
    const settings = await getLoyaltySettings();

    return json(
      {
        claimedPoints: 0,
        user: serializeClient({ ...newUser, _id: insertRes.insertedId }),
        settings: {
          pointsPerReward: settings.pointsPerReward,
          rewardTitle: settings.rewardTitle,
          rewardDescription: settings.rewardDescription,
          isActive: settings.isActive
        }
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    if (err instanceof DatabaseUnavailableError) {
      return json({ error: err.message }, { status: 503 });
    }
    if (typeof err === 'object' && err !== null && 'code' in err && (err as { code?: number }).code === 11000) {
      return json(
        { error: 'Já existe uma conta cadastrada com este e-mail ou WhatsApp.' },
        { status: 409 }
      );
    }
    return json({ error: 'Não foi possível concluir o cadastro agora.' }, { status: 500 });
  }
};

import fs from 'node:fs';

/**
 * Lê segredos priorizando Docker Secrets (/run/secrets/<secretFile>) em produção
 * e fazendo fallback para variáveis de ambiente (process.env[envVar]) em desenvolvimento local.
 */
export function readSecret(secretFile: string, envVar: string): string {
  const dockerSecretPath = `/run/secrets/${secretFile}`;
  try {
    if (fs.existsSync(dockerSecretPath)) {
      const val = fs.readFileSync(dockerSecretPath, 'utf8').trim();
      if (val) return val;
    }
  } catch {
    // Fallback silencioso para ambiente local
  }

  return (
    (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.[
      envVar
    ]?.trim() || ''
  );
}

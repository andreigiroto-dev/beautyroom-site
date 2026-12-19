export interface AnamnesisData {
  // Página 1 — Cadastro complementar & Procedimento
  cpf: string;
  address: string;
  howFound: string;
  procedureSummary: string;

  // Página 1 — Avaliação
  doneBefore: boolean | null;
  hasAllergy: boolean | null;
  allergyDetails: string;
  isPregnant: boolean | null;
  inTreatment: boolean | null;
  treatmentDetails: string;
  conditions: string[];
  professionalNotes: string;

  // Página 1 — Termo de Responsabilidade
  consentAccepted: boolean;
  signatureName: string;
  signatureImage: string;
  consentDate: string;

  // Página 2 — Sobrancelhas
  browsProcedures: string[];
  browLamination: boolean;
  browLaminationTime: string;
  browLaminationColor: string;
  browMicro: boolean;
  browMicroBlade: string;
  browMicroColor: string;
  browMicroStyle: string;
  browsNotes: string;

  // Página 2 — Cílios
  lashLifting: boolean;
  lashLiftingTime: string;
  lashLiftingMold: string;
  lashLiftingColor: string;
  lashExtension: boolean;
  lashExtensionModel: string;
  lashExtensionAdhesive: string;
  lashExtensionMapping: string;
  lashesNotes: string;

  // Página 2 — Lábios
  lipsHydragloss: boolean;
  lipsMicro: boolean;
  lipsMicroBlade: string;
  lipsMicroColor: string;
  lipsMicroPasses: string;
  lipsNotes: string;

  // Página 2 — Retornos & Rodapé
  returnsNotes: string;
  professionalName: string;
  attendanceDate: string;
}

export const ANAMNESIS_CONDITIONS = [
  'Hipertensão',
  'Diabetes',
  'Depressão',
  'Tireoide',
  'Fumante'
] as const;

export const BROW_PROCEDURE_OPTIONS = [
  'Design',
  'Design + Henna',
  'Design + Tintura',
  'Detox',
  'Reconstrução'
] as const;

export const RESPONSIBILITY_TERM_TEXT =
  'Autorizo a realização do procedimento, assim como registros de "antes e depois" para documentação e divulgação do profissional. Declaro verdadeiras as informações acima. Me comprometo a seguir os cuidados necessários após o procedimento.';

export function createEmptyAnamnesis(): AnamnesisData {
  return {
    cpf: '',
    address: '',
    howFound: '',
    procedureSummary: '',

    doneBefore: null,
    hasAllergy: null,
    allergyDetails: '',
    isPregnant: null,
    inTreatment: null,
    treatmentDetails: '',
    conditions: [],
    professionalNotes: '',

    consentAccepted: false,
    signatureName: '',
    signatureImage: '',
    consentDate: '',

    browsProcedures: [],
    browLamination: false,
    browLaminationTime: '',
    browLaminationColor: '',
    browMicro: false,
    browMicroBlade: '',
    browMicroColor: '',
    browMicroStyle: '',
    browsNotes: '',

    lashLifting: false,
    lashLiftingTime: '',
    lashLiftingMold: '',
    lashLiftingColor: '',
    lashExtension: false,
    lashExtensionModel: '',
    lashExtensionAdhesive: '',
    lashExtensionMapping: '',
    lashesNotes: '',

    lipsHydragloss: false,
    lipsMicro: false,
    lipsMicroBlade: '',
    lipsMicroColor: '',
    lipsMicroPasses: '',
    lipsNotes: '',

    returnsNotes: '',
    professionalName: 'Thais Leite',
    attendanceDate: ''
  };
}

function cleanLine(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function cleanMultiline(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

function cleanTriState(val: unknown): boolean | null {
  if (val === true) return true;
  if (val === false) return false;
  return null;
}

function cleanSignatureDataUrl(val: unknown): string {
  if (typeof val !== 'string') return '';
  const t = val.trim();
  if (!t || t.length > 150_000) return '';
  return /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(t) ? t : '';
}

function cleanIsoDate(val: unknown): string {
  if (typeof val !== 'string') return '';
  const t = val.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : '';
}

function cleanAllowedList(val: unknown, allowed: readonly string[]): string[] {
  if (!Array.isArray(val)) return [];
  const allowedSet = new Set(allowed);
  const out: string[] = [];
  for (const item of val) {
    if (typeof item === 'string' && allowedSet.has(item) && !out.includes(item)) {
      out.push(item);
    }
  }
  return out;
}

export function sanitizeAnamnesis(raw: unknown): AnamnesisData {
  const base = createEmptyAnamnesis();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;

  const hasAllergy = cleanTriState(r.hasAllergy);
  const inTreatment = cleanTriState(r.inTreatment);

  return {
    cpf: cleanLine(r.cpf, 20),
    address: cleanLine(r.address, 180),
    howFound: cleanLine(r.howFound, 120),
    procedureSummary: cleanLine(r.procedureSummary, 200),

    doneBefore: cleanTriState(r.doneBefore),
    hasAllergy,
    allergyDetails: hasAllergy === false ? '' : cleanLine(r.allergyDetails, 160),
    isPregnant: cleanTriState(r.isPregnant),
    inTreatment,
    treatmentDetails: inTreatment === false ? '' : cleanLine(r.treatmentDetails, 160),
    conditions: cleanAllowedList(r.conditions, ANAMNESIS_CONDITIONS),
    professionalNotes: cleanMultiline(r.professionalNotes, 800),

    consentAccepted: Boolean(r.consentAccepted),
    signatureName: cleanLine(r.signatureName, 100),
    signatureImage: cleanSignatureDataUrl(r.signatureImage),
    consentDate: cleanIsoDate(r.consentDate),

    browsProcedures: cleanAllowedList(r.browsProcedures, BROW_PROCEDURE_OPTIONS),
    browLamination: Boolean(r.browLamination),
    browLaminationTime: cleanLine(r.browLaminationTime, 60),
    browLaminationColor: cleanLine(r.browLaminationColor, 60),
    browMicro: Boolean(r.browMicro),
    browMicroBlade: cleanLine(r.browMicroBlade, 60),
    browMicroColor: cleanLine(r.browMicroColor, 60),
    browMicroStyle: cleanLine(r.browMicroStyle, 80),
    browsNotes: cleanMultiline(r.browsNotes, 800),

    lashLifting: Boolean(r.lashLifting),
    lashLiftingTime: cleanLine(r.lashLiftingTime, 60),
    lashLiftingMold: cleanLine(r.lashLiftingMold, 60),
    lashLiftingColor: cleanLine(r.lashLiftingColor, 60),
    lashExtension: Boolean(r.lashExtension),
    lashExtensionModel: cleanLine(r.lashExtensionModel, 80),
    lashExtensionAdhesive: cleanLine(r.lashExtensionAdhesive, 80),
    lashExtensionMapping: cleanLine(r.lashExtensionMapping, 100),
    lashesNotes: cleanMultiline(r.lashesNotes, 800),

    lipsHydragloss: Boolean(r.lipsHydragloss),
    lipsMicro: Boolean(r.lipsMicro),
    lipsMicroBlade: cleanLine(r.lipsMicroBlade, 60),
    lipsMicroColor: cleanLine(r.lipsMicroColor, 60),
    lipsMicroPasses: cleanLine(r.lipsMicroPasses, 60),
    lipsNotes: cleanMultiline(r.lipsNotes, 800),

    returnsNotes: cleanMultiline(r.returnsNotes, 2000),
    professionalName: cleanLine(r.professionalName, 80),
    attendanceDate: cleanIsoDate(r.attendanceDate)
  };
}

export function hasAnamnesisContent(a: AnamnesisData | null | undefined): boolean {
  if (!a) return false;
  return Boolean(
    a.cpf ||
      a.address ||
      a.howFound ||
      a.procedureSummary ||
      a.doneBefore !== null ||
      a.hasAllergy !== null ||
      a.allergyDetails ||
      a.isPregnant !== null ||
      a.inTreatment !== null ||
      a.treatmentDetails ||
      a.conditions.length > 0 ||
      a.professionalNotes ||
      a.consentAccepted ||
      a.signatureName ||
      a.signatureImage ||
      a.consentDate ||
      a.browsProcedures.length > 0 ||
      a.browLamination ||
      a.browLaminationTime ||
      a.browLaminationColor ||
      a.browMicro ||
      a.browMicroBlade ||
      a.browMicroColor ||
      a.browMicroStyle ||
      a.browsNotes ||
      a.lashLifting ||
      a.lashLiftingTime ||
      a.lashLiftingMold ||
      a.lashLiftingColor ||
      a.lashExtension ||
      a.lashExtensionModel ||
      a.lashExtensionAdhesive ||
      a.lashExtensionMapping ||
      a.lashesNotes ||
      a.lipsHydragloss ||
      a.lipsMicro ||
      a.lipsMicroBlade ||
      a.lipsMicroColor ||
      a.lipsMicroPasses ||
      a.lipsNotes ||
      a.returnsNotes ||
      a.attendanceDate
  );
}

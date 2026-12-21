export type LoyaltyModality = 'attendance' | 'referral' | 'social';

export const LOYALTY_MODALITY_KEYS: readonly LoyaltyModality[] = [
  'attendance',
  'referral',
  'social'
] as const;

export interface ModalityRuleConfig {
  pointsPerReward: number;
  defaultPointsPerAction: number;
  rewardTitle: string;
  rewardDescription: string;
  isActive: boolean;
}

export type LoyaltyModalitiesConfig = Record<LoyaltyModality, ModalityRuleConfig>;

export interface ModalityMeta {
  key: LoyaltyModality;
  label: string;
  shortLabel: string;
  icon: string;
  defaultActionLabel: string;
}

export const LOYALTY_MODALITY_META: Record<LoyaltyModality, ModalityMeta> = {
  attendance: {
    key: 'attendance',
    label: 'Atendimentos',
    shortLabel: 'Atendimentos',
    icon: '✨',
    defaultActionLabel: 'Procedimento concluído no estúdio'
  },
  referral: {
    key: 'referral',
    label: 'Indicação Pessoal',
    shortLabel: 'Indicação',
    icon: '🤝',
    defaultActionLabel: 'Indicação pessoal confirmada'
  },
  social: {
    key: 'social',
    label: 'Marcação em Redes Sociais',
    shortLabel: 'Redes Sociais',
    icon: '📲',
    defaultActionLabel: 'Marcação em redes sociais confirmada'
  }
};

export const DEFAULT_MODALITIES_CONFIG: LoyaltyModalitiesConfig = {
  attendance: {
    pointsPerReward: 10,
    defaultPointsPerAction: 1,
    rewardTitle: '1 procedimento brinde especial',
    rewardDescription:
      'A cada 10 procedimentos concluídos no Beauty Room, você ganha 1 procedimento brinde (procedimento oficial definido pelo estúdio).',
    isActive: true
  },
  referral: {
    pointsPerReward: 5,
    defaultPointsPerAction: 1,
    rewardTitle: '1 brinde especial por indicação',
    rewardDescription:
      'Indique amigas para o Beauty Room: a cada indicação que concluir um atendimento, você acumula pontos neste cartão.',
    isActive: true
  },
  social: {
    pointsPerReward: 5,
    defaultPointsPerAction: 1,
    rewardTitle: '1 mimo especial por marcação nas redes',
    rewardDescription:
      'Compartilhe seu resultado e marque o Beauty Room nas redes sociais para acumular pontos e desbloquear este brinde.',
    isActive: true
  }
};

export function parseLoyaltyModality(raw: unknown): LoyaltyModality {
  if (raw === 'referral' || raw === 'social' || raw === 'attendance') {
    return raw;
  }
  return 'attendance';
}

export function getModalityUserFields(modality: LoyaltyModality): {
  balance: 'pointsBalance' | 'referralPointsBalance' | 'socialPointsBalance';
  lifetime: 'lifetimePoints' | 'referralLifetimePoints' | 'socialLifetimePoints';
  redeemed: 'rewardsRedeemed' | 'referralRewardsRedeemed' | 'socialRewardsRedeemed';
} {
  if (modality === 'referral') {
    return {
      balance: 'referralPointsBalance',
      lifetime: 'referralLifetimePoints',
      redeemed: 'referralRewardsRedeemed'
    };
  }
  if (modality === 'social') {
    return {
      balance: 'socialPointsBalance',
      lifetime: 'socialLifetimePoints',
      redeemed: 'socialRewardsRedeemed'
    };
  }
  return {
    balance: 'pointsBalance',
    lifetime: 'lifetimePoints',
    redeemed: 'rewardsRedeemed'
  };
}

export function normalizeModalitiesConfig(raw?: {
  pointsPerReward?: number;
  rewardTitle?: string;
  rewardDescription?: string;
  isActive?: boolean;
  modalities?: Partial<Record<LoyaltyModality, Partial<ModalityRuleConfig>>>;
}): LoyaltyModalitiesConfig {
  const attRaw = raw?.modalities?.attendance;
  const refRaw = raw?.modalities?.referral;
  const socRaw = raw?.modalities?.social;

  return {
    attendance: {
      pointsPerReward:
        attRaw?.pointsPerReward ?? raw?.pointsPerReward ?? DEFAULT_MODALITIES_CONFIG.attendance.pointsPerReward,
      defaultPointsPerAction:
        attRaw?.defaultPointsPerAction ?? DEFAULT_MODALITIES_CONFIG.attendance.defaultPointsPerAction,
      rewardTitle:
        attRaw?.rewardTitle ?? raw?.rewardTitle ?? DEFAULT_MODALITIES_CONFIG.attendance.rewardTitle,
      rewardDescription:
        attRaw?.rewardDescription ??
        raw?.rewardDescription ??
        DEFAULT_MODALITIES_CONFIG.attendance.rewardDescription,
      isActive: attRaw?.isActive ?? raw?.isActive ?? true
    },
    referral: {
      pointsPerReward: refRaw?.pointsPerReward ?? DEFAULT_MODALITIES_CONFIG.referral.pointsPerReward,
      defaultPointsPerAction:
        refRaw?.defaultPointsPerAction ?? DEFAULT_MODALITIES_CONFIG.referral.defaultPointsPerAction,
      rewardTitle: refRaw?.rewardTitle ?? DEFAULT_MODALITIES_CONFIG.referral.rewardTitle,
      rewardDescription:
        refRaw?.rewardDescription ?? DEFAULT_MODALITIES_CONFIG.referral.rewardDescription,
      isActive: refRaw?.isActive ?? true
    },
    social: {
      pointsPerReward: socRaw?.pointsPerReward ?? DEFAULT_MODALITIES_CONFIG.social.pointsPerReward,
      defaultPointsPerAction:
        socRaw?.defaultPointsPerAction ?? DEFAULT_MODALITIES_CONFIG.social.defaultPointsPerAction,
      rewardTitle: socRaw?.rewardTitle ?? DEFAULT_MODALITIES_CONFIG.social.rewardTitle,
      rewardDescription:
        socRaw?.rewardDescription ?? DEFAULT_MODALITIES_CONFIG.social.rewardDescription,
      isActive: socRaw?.isActive ?? true
    }
  };
}

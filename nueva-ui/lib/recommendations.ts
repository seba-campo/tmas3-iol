import type { PortfolioProfile, RiskLevel } from '@/lib/portfolio'

export type ProfileOption = {
  level: RiskLevel
  label: string
  description: string
}

export const PROFILE_OPTIONS: readonly ProfileOption[] = [
  {
    level: 'conservador',
    label: 'Conservador',
    description: 'Prioriza preservar el capital. Acepta rendimientos moderados con caídas muy acotadas.',
  },
  {
    level: 'moderado',
    label: 'Moderado',
    description: 'Busca crecer por encima de la renta fija y tolera caídas temporales de hasta 15%.',
  },
  {
    level: 'agresivo',
    label: 'Agresivo',
    description: 'Apunta al máximo crecimiento y acepta caídas fuertes con alta volatilidad.',
  },
]

// Catálogo local por perfil. Aquí se reemplaza por la respuesta del MCP.
const RECOMMENDED_PORTFOLIOS: Record<RiskLevel, PortfolioProfile> = {
  conservador: {
    risk: {
      level: 'conservador',
      score: 1.8,
      summary:
        'Prioriza la preservación del capital y la liquidez. Tolera caídas mínimas a cambio de rendimientos estables.',
    },
    portfolio: {
      currency: 'ARS',
      allocations: [
        {
          asset: 'Fondo money market',
          category: 'Fondo común de inversión',
          weight: 40,
          rationale: 'Liquidez diaria con bajo riesgo de mercado.',
        },
        {
          asset: 'AL30',
          category: 'Bono soberano en dólares',
          weight: 30,
          rationale: 'Renta fija con cupón y alta liquidez.',
        },
        {
          asset: 'Letras del Tesoro (LECAP)',
          category: 'Renta fija en pesos',
          weight: 20,
          rationale: 'Rendimiento en pesos con vencimiento corto.',
        },
        {
          asset: 'GLD (CEDEAR)',
          category: 'Oro',
          weight: 10,
          rationale: 'Cobertura frente a volatilidad y pérdida de poder adquisitivo.',
        },
      ],
    },
  },
  moderado: {
    risk: {
      level: 'moderado',
      score: 3.4,
      summary:
        'Tolera caídas temporales de hasta 15% a cambio de un crecimiento superior a la renta fija. Prioriza liquidez en el corto plazo y diversificación entre activos locales e internacionales.',
    },
    portfolio: {
      currency: 'ARS',
      allocations: [
        {
          asset: 'AL30',
          category: 'Bono soberano en dólares',
          weight: 30,
          rationale: 'Renta fija con cupón y alta liquidez.',
        },
        {
          asset: 'Fondo money market',
          category: 'Fondo común de inversión',
          weight: 20,
          rationale: 'Reserva para gastos y oportunidades.',
        },
        {
          asset: 'GGAL / YPFD',
          category: 'Acciones argentinas líderes',
          weight: 20,
          rationale: 'Exposición local con alta bursatilidad.',
        },
        {
          asset: 'SPY / QQQ (CEDEAR)',
          category: 'Renta variable internacional',
          weight: 20,
          rationale: 'Crecimiento diversificado en mercados desarrollados.',
        },
        {
          asset: 'GLD (CEDEAR)',
          category: 'Oro',
          weight: 10,
          rationale: 'Cobertura frente a volatilidad y pérdida de poder adquisitivo.',
        },
      ],
    },
  },
  agresivo: {
    risk: {
      level: 'agresivo',
      score: 4.6,
      summary:
        'Busca el máximo crecimiento de mediano plazo. Tolera caídas significativas y alta volatilidad a cambio de mayor retorno esperado.',
    },
    portfolio: {
      currency: 'ARS',
      allocations: [
        {
          asset: 'GGAL / YPFD',
          category: 'Acciones argentinas líderes',
          weight: 35,
          rationale: 'Alta exposición a la bolsa local.',
        },
        {
          asset: 'SPY / QQQ (CEDEAR)',
          category: 'Renta variable internacional',
          weight: 40,
          rationale: 'Crecimiento de compañías tecnológicas y de mercados desarrollados.',
        },
        {
          asset: 'AL30',
          category: 'Bono soberano en dólares',
          weight: 15,
          rationale: 'Amortigua caídas y aporta liquidez.',
        },
        {
          asset: 'GLD (CEDEAR)',
          category: 'Oro',
          weight: 10,
          rationale: 'Cobertura frente a crisis de mercado.',
        },
      ],
    },
  },
}

export function getRecommendedPortfolio(level: RiskLevel): PortfolioProfile {
  return RECOMMENDED_PORTFOLIOS[level]
}

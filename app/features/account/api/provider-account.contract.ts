// verified against OpenAPI spec (UpdateProviderAccountDto + ProviderAccountResponseDto)

import type {
  PillarsJson,
  FaqItem,
  BenefitsJson,
  HowItWorksStep,
  EducationalContentJson,
  ProblemStatementJson,
  SectionTitlesJson,
  FitItem,
  FitJson,
  FreeTextJson
} from '~/features/seo/api/public-provider-profile.contract'

export interface CredentialItem {
  title: string
  institution?: string
  year?: number | null
  verified?: boolean
  logoAssetId?: string
  logoUrl?: string | null
  featured?: boolean
  kind?: 'diploma' | 'certification'
}

export interface SocialLinks {
  linkedin?: string
  facebook?: string
  instagram?: string
  website?: string
}

export interface TestimonialItem {
  quote: string
  firstName: string
  age?: number
  location?: string
  rating?: number
  result?: string
}

export interface PublishChecklistItems {
  readonly hasIdentity: boolean
  readonly hasBio: boolean
  readonly hasPhoto: boolean
  readonly hasOffer: boolean
  readonly hasTemplate: boolean
}

export interface PublishChecklist {
  readonly isReady: boolean
  readonly missingItems: readonly string[]
  readonly items: PublishChecklistItems
}

export type ProviderAccountResponse = {
  email: string
  firstname: string
  lastname: string
  bio: string | null
  specialties: string[]
  slug: string
  customDomain?: string | null
  defaultDiscoveryDurationMinutes: number
  discoveryBufferAfterMinutes: number
  minBookingNoticeHours: number
  longBio: string | null
  credentials: CredentialItem[]
  city: string | null
  region: string | null
  socialLinks: SocialLinks
  publicPhone: string | null
  urgencyText: string | null
  heroHeadline: string | null
  heroDescription?: string | null
  testimonialsJson: TestimonialItem[]
  leadMagnetUrl: string | null
  leadMagnetTitle: string | null
  googleAdsId: string | null
  googleAdsConversionLabel: string | null
  googleTagId?: string | null
  microsoftClarityId: string | null
  // Coach Page Configuration (YC1.2 / YC3.1)
  coachPageTemplateId: string | null
  sectionsConfig: Record<string, boolean>
  sectionTitlesJson?: SectionTitlesJson | null
  brandColor: string | null
  brandAccentColor?: string | null
  pillarsJson: PillarsJson | null
  faqJson: FaqItem[] | null
  benefitsJson: BenefitsJson | null
  howItWorksJson: HowItWorksStep[] | null
  educationalContentJson: EducationalContentJson | null
  problemStatementJson: ProblemStatementJson | null
  fitJson?: FitJson | null
  /** YB.1.1 — Bloc de texte libre, entre bénéfices et « qui suis-je ». */
  freeTextJson?: FreeTextJson | null
  // White-label email branding (story 0-20a/0-20c) — replaces "Keova" in transactional emails
  brandName: string | null
  logoUrl: string | null
  // Photos publiques (Story 0-28 CR-3) — exposées pour permettre à la live preview
  // de refléter les photos réellement affichées sur la page publique du coach.
  imageUrl: string | null
  heroImageUrl: string | null
  heroImageDisabled?: boolean
  secondaryPhotoUrl: string | null
  problemStatementPhotoUrl?: string | null
  // Legal fields (AC-1)
  legalCompanyName?: string | null
  legalSiret?: string | null
  legalAddress?: string | null
  legalDirector?: string | null
  legalRcpInsurance?: string | null
  legalEmail?: string | null
  // VAT franchise (phs-1-web) — lecture seule, source de vérité : /provider/vat-franchise
  vatFranchiseActive?: boolean
  vatFranchiseDeclaredAt?: string | null
  // Publication lifecycle (SPEC-coach-page-publication-and-preview)
  isPublished: boolean
  publishedAt: string | null
  isTest: boolean
  publishChecklist: PublishChecklist
  // Plan & feature gating (Story 18.2) — LECTURE SEULE.
  // Le plan se change côté admin (15-5) : ces champs n'ont volontairement PAS
  // d'équivalent dans `UpdateProviderAccountRequest`.
  // `plan: null` + `enabledFeatures: []` = cas défensif où l'API n'a résolu
  // aucun accès (aucune feature accordée dans le doute).
  plan: { slug: string, name: string } | null
  enabledFeatures: string[]
  updatedAt?: string
}

export type UpdateProviderAccountRequest = {
  firstname?: string
  lastname?: string
  bio?: string | null
  specialties?: string[]
  slug?: string
  defaultDiscoveryDurationMinutes?: number
  discoveryBufferAfterMinutes?: number
  minBookingNoticeHours?: number
  longBio?: string | null
  credentials?: CredentialItem[]
  city?: string | null
  region?: string | null
  socialLinks?: SocialLinks
  publicPhone?: string | null
  urgencyText?: string | null
  heroHeadline?: string | null
  heroDescription?: string | null
  testimonialsJson?: TestimonialItem[]
  leadMagnetUrl?: string | null
  leadMagnetTitle?: string | null
  googleAdsId?: string | null
  googleAdsConversionLabel?: string | null
  googleTagId?: string | null
  microsoftClarityId?: string | null
  // Coach Page Configuration (YC3.1)
  coachPageTemplateId?: string | null
  sectionsConfig?: Record<string, boolean>
  sectionTitlesJson?: SectionTitlesJson | null
  brandColor?: string | null
  brandAccentColor?: string | null
  pillarsJson?: PillarsJson | null
  faqJson?: FaqItem[] | null
  benefitsJson?: BenefitsJson | null
  howItWorksJson?: HowItWorksStep[] | null
  educationalContentJson?: EducationalContentJson | null
  problemStatementJson?: ProblemStatementJson | null
  fitJson?: FitJson | null
  /** YB.1.1 — Bloc de texte libre. `null` efface le bloc. */
  freeTextJson?: FreeTextJson | null
  // White-label email branding (story 0-20a/0-20c)
  brandName?: string | null
  logoUrl?: string | null
  heroImageUrl?: string | null
  heroImageDisabled?: boolean
  problemStatementPhotoUrl?: string | null
  // Legal fields (AC-1)
  legalCompanyName?: string | null
  legalSiret?: string | null
  legalAddress?: string | null
  legalDirector?: string | null
  legalRcpInsurance?: string | null
  legalEmail?: string | null
}

// Re-export JSONB types for convenience
export type { PillarsJson, FaqItem, BenefitsJson, HowItWorksStep, EducationalContentJson, ProblemStatementJson, SectionTitlesJson, FitItem, FitJson, FreeTextJson }

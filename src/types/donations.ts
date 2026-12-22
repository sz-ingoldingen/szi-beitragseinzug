import { z } from 'zod';

export type DonationEntryType = 'uebungsleiter' | 'ehrenamt' | 'geldspende';

export type DonationWorkflowStatus =
  | 'entwurf'
  | 'versendet'
  | 'auszahlung'
  | 'verzicht'
  | 'bereit'
  | 'erledigt';

export interface DonationEntry {
  id: string;
  name: string;
  street: string;
  zipCity: string;
  email: string;
  iban: string;
  bic: string;
  type: DonationEntryType;
  amount: number;
  activity: string;
  /** Abrechnungsjahr / Zeitraum bei Pauschalen (z. B. "2026") */
  billingYear?: string;
  /** Anspruchsgrundlage bei Pauschalen (z. B. "Ausschussbeschluss", "Übungsleitervertrag") */
  claimBasis?: string;
  /** Tag des Spendeneingangs (bei Geldspende) bzw. Datum der Anspruchsgrundlage (bei Pauschalen) */
  date: string;
  /** Optionales tatsächliches Fälligkeitsdatum (bei Pauschalen nur befüllen, wenn vereinbart) */
  dueDate?: string;
  /** Datum der unterschriebenen Verzichtserklärung (für Zuwendungsbestätigung als Tag der Zuwendung) */
  waiverDate: string;
  status: DonationWorkflowStatus;
  selected: boolean;
  notes: string;
  /** Fortlaufende Belegnummer der ausgestellten Zuwendungsbestätigung (z. B. "ZB-2026-0001") */
  receiptNumber?: string;
  /** Datum des Vorab-E-Mail-Versands der unterschriftslosen Zuwendungsbestätigung (z. B. "22.12.2026") */
  previewSentAt?: string;
}

export type TransferCsvFormat = 'atruvia' | 'compact';

export interface DonationTransferExportSettings {
  format: TransferCsvFormat;
  templateNamePattern: string;
  purposePattern: string;
}

export const DEFAULT_TRANSFER_EXPORT_SETTINGS: DonationTransferExportSettings = {
  format: 'atruvia',
  templateNamePattern: '{name}',
  purposePattern: '{art} - {activity}',
};

export const ALLOWANCE_LIMITS_2026: Record<'uebungsleiter' | 'ehrenamt', number> = {
  uebungsleiter: 3300, // § 3 Nr. 26 EStG ab 01.01.2026
  ehrenamt: 960,       // § 3 Nr. 26a EStG ab 01.01.2026
};

export const CLAIM_BASIS_PRESETS: string[] = [
  'Ausschussbeschluss',
  'Vorstandsbeschluss',
  'Generalversammlungsbeschluss',
  'Übungsleitervertrag',
  'Ehrenamtsvertrag',
  'Honorarvertrag',
  'Einzelvereinbarung',
];

export const DONATION_TYPE_LABELS: Record<DonationEntryType, string> = {
  uebungsleiter: 'Übungsleiterpauschale (§ 3 Nr. 26 EStG)',
  ehrenamt: 'Ehrenamtspauschale (§ 3 Nr. 26a EStG)',
  geldspende: 'Geldspende (Zahlungseingang)',
};

export const DONATION_TYPE_SHORT_LABELS: Record<DonationEntryType, string> = {
  uebungsleiter: 'Übungsleiterpauschale',
  ehrenamt: 'Ehrenamtspauschale',
  geldspende: 'Geldspende',
};

export const DONATION_STATUS_LABELS: Record<DonationWorkflowStatus, string> = {
  entwurf: 'Entwurf',
  versendet: 'Erklärung versendet',
  auszahlung: 'Auszahlung gewählt',
  verzicht: 'Verzicht gewählt (Spende)',
  bereit: 'Spendeneingang (Bereit)',
  erledigt: 'Bescheinigt / Erledigt',
};

export const donationEntrySchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  street: z.string().default(''),
  zipCity: z.string().default(''),
  email: z.string().default(''),
  iban: z.string().default(''),
  bic: z.string().default(''),
  type: z.enum(['uebungsleiter', 'ehrenamt', 'geldspende']),
  amount: z.number().nonnegative(),
  activity: z.string().default(''),
  billingYear: z.string().default(''),
  claimBasis: z.string().default(''),
  date: z.string().default(''),
  dueDate: z.string().default(''),
  waiverDate: z.string().default(''),
  status: z.enum(['entwurf', 'versendet', 'auszahlung', 'verzicht', 'bereit', 'erledigt']),
  selected: z.boolean().default(true),
  notes: z.string().default(''),
  receiptNumber: z.string().default(''),
  previewSentAt: z.string().default(''),
});

export const donationWorkspaceExportSchema = z.object({
  version: z.number().default(1),
  exportedAt: z.string().optional(),
  entries: z.array(donationEntrySchema),
});

export const waiverLinkPayloadSchema = z.object({
  entryId: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(['uebungsleiter', 'ehrenamt']),
  amount: z.number().positive(),
  activity: z.string().default(''),
  billingYear: z.string().default(''),
  claimBasis: z.string().default(''),
  claimDate: z.string().default(''),
  dueDate: z.string().default(''),
  clubName: z.string().min(1),
  clubAddress: z.string().default(''),
  recipientEmail: z.string().default(''),
});

export type WaiverLinkPayload = z.infer<typeof waiverLinkPayloadSchema>;

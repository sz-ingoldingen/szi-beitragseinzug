import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  ClipboardPaste,
  Sparkles,
  Download,
  Upload,
  Landmark,
  Search,
  Trash2,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  CheckCircle2,
  Send,
  Banknote,
  FileCheck2,
  Users,
  Link2,
  X,
  Eye,
  EyeOff,
  FileDown,
  Lock,
  Mail,
} from 'lucide-react';
import {
  CLAIM_BASIS_PRESETS,
  DONATION_STATUS_LABELS,
  DONATION_TYPE_LABELS,
  DONATION_TYPE_SHORT_LABELS,
  DonationEntry,
  DonationEntryType,
  DonationTransferExportSettings,
  DonationWorkflowStatus,
} from '../types/donations';
import { ClubInvoiceSettings } from '../types/invoice';
import {
  assignSequentialReceiptNumbers,
  buildReceiptPdfFileName,
  computeAllowanceLimitWarnings,
  createDonationEntryId,
  enrichDonationEntriesFromMembers,
  getClubPlaceholderWarnings,
  getClubSettingsReceiptErrors,
  getEntryReceiptErrors,
  getReceiptValidationErrors,
  getTaxExemptionValidityWarning,
  isPlaceholderTaxNumber,
  isRealSepaIban,
  isReceiptEligible,
  isValidRequiredEmail,
  pruneGeneratedReceiptIds,
} from '../utils/donationParser';
import { createDemoDonationEntries } from '../utils/donationSampleData';
import {
  clearLegacyDonationEntries,
  consumeLegacyDonationEntries,
  decryptWorkspaceBackupJson,
  encryptWorkspaceBackupJson,
  hasLegacyDonationEntries,
  isEncryptedWorkspaceBackup,
  loadTransferExportSettings,
  parseDonationWorkspaceJson,
  saveTransferExportSettings,
  serializeDonationWorkspaceJson,
} from '../utils/donationStorage';
import { formatDateGerman } from '../utils/invoiceStorage';
import { downloadBlobFile } from '../utils/download';
import { Member, maskIBAN } from '../utils/sepaCalculator';
import { ClubTaxSettingsPanel } from './ClubTaxSettingsPanel';
import { DonationPasteModal } from './DonationPasteModal';
import { DonationSendModal } from './DonationSendModal';
import { PayoutExportModal } from './PayoutExportModal';
import { ReceiptEmailModal } from './ReceiptEmailModal';

interface DonationsWorkspaceProps {
  entries?: DonationEntry[];
  onEntriesChange?: React.Dispatch<React.SetStateAction<DonationEntry[]>>;
  clubSettings: ClubInvoiceSettings;
  onSaveClubSettings: (updated: ClubInvoiceSettings) => void;
  rawMembers: Member[];
  onDownloadCsv: (csvContent: string, fileName: string) => void;
}

type StatusFilter = 'all' | 'open' | DonationWorkflowStatus | 'receipt_ready';

export function DonationsWorkspace({
  entries: controlledEntries,
  onEntriesChange,
  clubSettings,
  onSaveClubSettings,
  rawMembers,
  onDownloadCsv,
}: DonationsWorkspaceProps): React.JSX.Element {
  const [internalEntries, setInternalEntries] = useState<DonationEntry[]>([]);
  const entries = controlledEntries ?? internalEntries;
  const setEntries: React.Dispatch<React.SetStateAction<DonationEntry[]>> =
    onEntriesChange ?? setInternalEntries;
  const [hasLegacyStorage, setHasLegacyStorage] = useState<boolean>(() =>
    hasLegacyDonationEntries()
  );
  const [privacyMode, setPrivacyMode] = useState<boolean>(true);
  const [revealedIbanIds, setRevealedIbanIds] = useState<Set<string>>(new Set());
  const [transferSettings, setTransferSettings] = useState<DonationTransferExportSettings>(() =>
    loadTransferExportSettings()
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [showSettingsPanel, setShowSettingsPanel] = useState<boolean>(false);
  const [isPasteModalOpen, setIsPasteModalOpen] = useState<boolean>(false);
  const [pasteInitialText, setPasteInitialText] = useState<string>('');
  const [isSendModalOpen, setIsSendModalOpen] = useState<boolean>(false);
  const [sendFocusEntryId, setSendFocusEntryId] = useState<string | null>(null);
  const [receiptEmailEntryId, setReceiptEmailEntryId] = useState<string | null>(null);
  const [isPayoutModalOpen, setIsPayoutModalOpen] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isGeneratingBatchPdf, setIsGeneratingBatchPdf] = useState<boolean>(false);
  const [lastGeneratedReceiptIds, setLastGeneratedReceiptIds] = useState<string[]>([]);
  const [lastGeneratedMode, setLastGeneratedMode] = useState<'single' | 'batch'>('batch');
  const [backupModalMode, setBackupModalMode] = useState<'export' | 'import' | null>(null);
  const [backupPassword, setBackupPassword] = useState<string>('');
  const [backupModalError, setBackupModalError] = useState<string>('');
  const [pendingEncryptedImport, setPendingEncryptedImport] = useState<string>('');
  const [isProcessingBackup, setIsProcessingBackup] = useState<boolean>(false);

  const workspaceFileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setLastGeneratedReceiptIds(prev => pruneGeneratedReceiptIds(prev, entries));
  }, [entries]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToastMsg({ type, text });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 5000);
  };

  const clubReceiptErrors = useMemo(
    () => getClubSettingsReceiptErrors(clubSettings),
    [clubSettings]
  );

  const taxValidityWarning = useMemo(
    () => getTaxExemptionValidityWarning(clubSettings),
    [clubSettings]
  );

  const clubPlaceholderWarnings = useMemo(
    () => getClubPlaceholderWarnings(clubSettings),
    [clubSettings]
  );

  const allowanceWarnings = useMemo(
    () => computeAllowanceLimitWarnings(entries),
    [entries]
  );

  const filteredEntries = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return entries.filter(e => {
      if (statusFilter === 'receipt_ready') {
        if (!isReceiptEligible(e)) return false;
      } else if (statusFilter === 'open') {
        if (e.status !== 'entwurf' && e.status !== 'versendet') return false;
      } else if (statusFilter !== 'all' && e.status !== statusFilter) {
        return false;
      }

      if (!q) return true;
      return (
        e.name.toLowerCase().includes(q) ||
        e.activity.toLowerCase().includes(q) ||
        (e.billingYear || '').toLowerCase().includes(q) ||
        (e.claimBasis || '').toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        e.notes.toLowerCase().includes(q) ||
        DONATION_TYPE_SHORT_LABELS[e.type].toLowerCase().includes(q)
      );
    });
  }, [entries, searchQuery, statusFilter]);

  const stats = useMemo(() => {
    const open = entries.filter(e => e.status === 'entwurf' || e.status === 'versendet');
    const receipts = entries.filter(e => isReceiptEligible(e));
    const payouts = entries.filter(e => e.status === 'auszahlung');
    const sum = (arr: DonationEntry[]) => arr.reduce((s, item) => s + item.amount, 0);
    return {
      openCount: open.length,
      openSum: sum(open),
      receiptCount: receipts.length,
      receiptSum: sum(receipts),
      payoutCount: payouts.length,
      payoutSum: sum(payouts),
      totalCount: entries.length,
      totalSum: sum(entries),
    };
  }, [entries]);

  // Ausgewählte bescheinigungsfähige Einträge für Sammel-PDF
  const selectedReceiptEntries = useMemo(
    () => entries.filter(e => e.selected && isReceiptEligible(e)),
    [entries]
  );

  const validSelectedReceipts = useMemo(
    () =>
      selectedReceiptEntries.filter(
        e => getReceiptValidationErrors(e, clubSettings).length === 0
      ),
    [selectedReceiptEntries, clubSettings]
  );

  const handleLoadDemo = () => {
    if (
      entries.length > 0 &&
      !window.confirm('Aktuelle Liste durch die Demodaten ersetzen?')
    ) {
      return;
    }
    const demo = createDemoDonationEntries(new Date().getFullYear());
    setEntries(demo);
    setLastGeneratedReceiptIds([]);
    showToast('success', `${demo.length} Demodaten-Zeilen geladen (Verzicht, Auszahlung & Geldspende).`);
  };

  const handleAddBlankRow = () => {
    const now = new Date();
    const newRow: DonationEntry = {
      id: createDonationEntryId(),
      name: '',
      street: '',
      zipCity: '',
      email: '',
      iban: '',
      bic: '',
      type: 'ehrenamt',
      amount: 0,
      activity: '',
      billingYear: String(now.getFullYear()),
      claimBasis: '',
      date: '',
      dueDate: '',
      waiverDate: '',
      status: 'entwurf',
      selected: true,
      notes: '',
    };
    setEntries(prev => [newRow, ...prev]);
    setExpandedIds(prev => new Set(prev).add(newRow.id));
  };

  const handleUpdateRow = (id: string, patch: Partial<DonationEntry>) => {
    setEntries(prev =>
      prev.map(row => {
        if (row.id !== id) return row;
        const next = { ...row, ...patch };
        // Sinnvolle automatische Statusanpassung bei Art-Wechsel
        if (patch.type) {
          if (patch.type === 'geldspende' && (row.status === 'entwurf' || row.status === 'versendet' || row.status === 'auszahlung' || row.status === 'verzicht')) {
            next.status = 'bereit';
          } else if (patch.type !== 'geldspende' && row.status === 'bereit') {
            next.status = 'entwurf';
          }
          if (patch.type !== 'geldspende' && !next.billingYear) {
            next.billingYear = String(new Date().getFullYear());
          }
        }
        return next;
      })
    );
  };

  const handleDeleteRow = (id: string) => {
    setEntries(prev => prev.filter(r => r.id !== id));
  };

  const handleToggleExpand = (id: string) => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const ensureIbanRevealed = (id: string) => {
    setRevealedIbanIds(prev => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const handleToggleRevealIban = (id: string) => {
    setRevealedIbanIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleMigrateLegacyStorage = () => {
    if (
      entries.length > 0 &&
      !window.confirm('Aktuelle Liste im Arbeitsspeicher durch die älteren Browser-Daten ersetzen?')
    ) {
      return;
    }
    const migrated = consumeLegacyDonationEntries();
    setHasLegacyStorage(false);
    if (migrated.length > 0) {
      setEntries(migrated);
      showToast(
        'success',
        `${migrated.length} Vorgänge in den Arbeitsspeicher übernommen und Browser-Speicher bereinigt.`
      );
    } else {
      showToast('success', 'Browser-Speicher bereinigt.');
    }
  };

  const handleDiscardLegacyStorage = () => {
    clearLegacyDonationEntries();
    setHasLegacyStorage(false);
    showToast('success', 'Ältere Klartext-Vorgangsdaten aus dem Browser-Speicher gelöscht.');
  };

  const handleSelectAllFiltered = (checked: boolean) => {
    const visibleIds = new Set(filteredEntries.map(e => e.id));
    setEntries(prev =>
      prev.map(e => (visibleIds.has(e.id) ? { ...e, selected: checked } : e))
    );
  };

  const handleImportPasted = (imported: DonationEntry[], mode: 'append' | 'replace') => {
    if (mode === 'replace') {
      setEntries(imported);
    } else {
      setEntries(prev => [...prev, ...imported]);
    }
    setLastGeneratedReceiptIds([]);
    showToast('success', `${imported.length} Zeilen aus Tabelle übernommen.`);
  };

  const handleEnrichFromMembers = () => {
    const {
      entries: enriched,
      matchedCount,
      ambiguousNames,
      inactiveSkippedNames,
    } = enrichDonationEntriesFromMembers(entries, rawMembers);
    setEntries(enriched);

    const warnings: string[] = [];
    if (ambiguousNames.length > 0) {
      warnings.push(
        `Mehrdeutige Namen übersprungen (bitte manuell prüfen): ${ambiguousNames.join(', ')}`
      );
    }
    if (inactiveSkippedNames.length > 0) {
      warnings.push(
        `Ausgetretene/verstorbene Mitglieder ignoriert: ${inactiveSkippedNames.join(', ')}`
      );
    }

    if (matchedCount > 0) {
      const suffix = warnings.length > 0 ? ` Hinweis: ${warnings.join(' | ')}` : '';
      showToast(
        'success',
        `Bei ${matchedCount} Personen fehlende Adress-/IBAN-Daten aus der Mitgliederliste ergänzt.${suffix}`
      );
    } else if (warnings.length > 0) {
      showToast('error', warnings.join(' | '));
    } else {
      showToast('error', 'Keine neuen Ergänzungen über die geladene Mitgliederliste gefunden.');
    }
  };

  const triggerJsonDownload = (content: string, filename: string) => {
    downloadBlobFile(content, 'application/json;charset=utf-8;', filename);
  };

  const handleExportWorkspaceJson = () => {
    setBackupPassword('');
    setBackupModalError('');
    setBackupModalMode('export');
  };

  const handleConfirmEncryptedExport = async () => {
    try {
      setBackupModalError('');
      setIsProcessingBackup(true);
      const encrypted = await encryptWorkspaceBackupJson(entries, backupPassword);
      triggerJsonDownload(
        encrypted,
        `SZI_Pauschalen_Spenden_Stand_${formatDateGerman(new Date())}.enc.json`
      );
      setBackupModalMode(null);
      setBackupPassword('');
      showToast('success', 'Verschlüsselte Sicherungsdatei (AES-256-GCM) heruntergeladen.');
    } catch (err) {
      setBackupModalError(err instanceof Error ? err.message : 'Verschlüsselung fehlgeschlagen.');
    } finally {
      setIsProcessingBackup(false);
    }
  };

  const handleConfirmPlainExport = () => {
    const json = serializeDonationWorkspaceJson(entries);
    triggerJsonDownload(json, `SZI_Pauschalen_Spenden_Stand_${formatDateGerman(new Date())}.json`);
    setBackupModalMode(null);
    setBackupPassword('');
    showToast(
      'success',
      'Unverschlüsselten Arbeitsstand exportiert – bitte nur sicher lokal ablegen.'
    );
  };

  const handleImportWorkspaceJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const text = String(ev.target?.result || '');
        if (isEncryptedWorkspaceBackup(text)) {
          setPendingEncryptedImport(text);
          setBackupPassword('');
          setBackupModalError('');
          setBackupModalMode('import');
          return;
        }
        const loaded = parseDonationWorkspaceJson(text);
        if (
          entries.length > 0 &&
          !window.confirm('Aktuelle Vorgangsliste im Arbeitsspeicher durch den geladenen Arbeitsstand ersetzen?')
        ) {
          return;
        }
        setEntries(loaded);
        setLastGeneratedReceiptIds([]);
        showToast('success', `${loaded.length} Einträge aus Arbeitsstand geladen.`);
      } catch {
        showToast('error', 'Die Datei konnte nicht als gültiger Arbeitsstand gelesen werden.');
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleConfirmEncryptedImport = async () => {
    try {
      setBackupModalError('');
      setIsProcessingBackup(true);
      const loaded = await decryptWorkspaceBackupJson(pendingEncryptedImport, backupPassword);
      if (
        entries.length > 0 &&
        !window.confirm('Aktuelle Vorgangsliste im Arbeitsspeicher durch den entschlüsselten Arbeitsstand ersetzen?')
      ) {
        return;
      }
      setEntries(loaded);
      setLastGeneratedReceiptIds([]);
      setPendingEncryptedImport('');
      setBackupPassword('');
      setBackupModalMode(null);
      showToast('success', `${loaded.length} Einträge aus verschlüsselter Sicherung geladen.`);
    } catch (err) {
      setBackupModalError(err instanceof Error ? err.message : 'Entschlüsselung fehlgeschlagen.');
    } finally {
      setIsProcessingBackup(false);
    }
  };

  const handleMarkAsSent = (entryIds: string[]) => {
    const idSet = new Set(entryIds);
    setEntries(prev =>
      prev.map(e => (idSet.has(e.id) ? { ...e, status: 'versendet' } : e))
    );
    showToast('success', `${entryIds.length} Einträge als „Erklärung versendet“ markiert.`);
  };

  const receiptEmailEntry = useMemo(
    () => entries.find(e => e.id === receiptEmailEntryId) ?? null,
    [entries, receiptEmailEntryId]
  );

  const validateEntriesForReceipt = (
    targetEntries: DonationEntry[],
    options?: { confirmAlreadyIssued?: boolean }
  ): boolean => {
    if (targetEntries.length === 0) {
      showToast('error', 'Bitte mindestens eine Zeile mit Status „Verzicht“ oder „Geldspende“ auswählen.');
      return false;
    }

    if (clubReceiptErrors.length > 0) {
      setShowSettingsPanel(true);
      showToast(
        'error',
        `Vereins- & Finanzamtsdaten unvollständig: ${clubReceiptErrors.join(', ')}.`
      );
      return false;
    }

    if (isPlaceholderTaxNumber(clubSettings.taxOfficeNumber)) {
      const onlyDemoEntries = targetEntries.every(e => e.id.startsWith('demo-'));
      if (!onlyDemoEntries) {
        setShowSettingsPanel(true);
        showToast(
          'error',
          'In den Stammdaten ist noch die Muster-Steuernummer (54001/12345) hinterlegt. Bitte vor dem Ausstellen echter Spendenbescheinigungen korrigieren.'
        );
        return false;
      }
      if (
        !window.confirm(
          'Hinweis: In den Stammdaten ist noch die Muster-Steuernummer (54001/12345) hinterlegt. Spendenbescheinigung trotzdem nur zu Testzwecken (Demodaten) erstellen?'
        )
      ) {
        setShowSettingsPanel(true);
        return false;
      }
    }

    if (
      taxValidityWarning &&
      !window.confirm(`${taxValidityWarning}\n\nTrotzdem Zuwendungsbestätigung(en) erstellen?`)
    ) {
      setShowSettingsPanel(true);
      return false;
    }

    const invalid = targetEntries.filter(e => getEntryReceiptErrors(e).length > 0);
    if (invalid.length > 0) {
      const firstErrors = getEntryReceiptErrors(invalid[0]).join(', ');
      setExpandedIds(prev => {
        const next = new Set(prev);
        invalid.forEach(item => next.add(item.id));
        return next;
      });
      showToast(
        'error',
        `Pflichtangaben fehlen bei ${invalid.length} Person(en), z. B. ${invalid[0].name || 'Unbenannt'}: ${firstErrors}.`
      );
      return false;
    }

    const limitHits = targetEntries.filter(e => Boolean(allowanceWarnings[e.id]));
    if (limitHits.length > 0) {
      const summary = limitHits
        .slice(0, 3)
        .map(e => `• ${e.name}: ${allowanceWarnings[e.id]}`)
        .join('\n');
      if (
        !window.confirm(
          `Achtung (§ 3 Nr. 26 / 26a EStG): Bei mindestens einer Person ist der steuerliche Jahresfreibetrag überschritten:\n${summary}\n\nTrotzdem Spendenbescheinigung(en) erstellen?`
        )
      ) {
        return false;
      }
    }

    if (options?.confirmAlreadyIssued !== false) {
      const alreadyIssued = targetEntries.filter(e => e.status === 'erledigt');
      if (alreadyIssued.length > 0) {
        const names = alreadyIssued.map(e => e.name || 'Unbenannt').join(', ');
        if (
          !window.confirm(
            `Für ${alreadyIssued.length} Zuwendung(en) wurde bereits eine Bescheinigung ausgestellt (Status „Erledigt“: ${names}). Eine erneute Ausgabe wird als „ZWEITSCHRIFT / DUPLIKAT“ gekennzeichnet. Fortfahren?`
          )
        ) {
          return false;
        }
      }
    }

    return true;
  };

  const generateReceiptPdfsForEntries = async (
    targetEntries: DonationEntry[],
    mode: 'single' | 'batch'
  ) => {
    if (!validateEntriesForReceipt(targetEntries, { confirmAlreadyIssued: true })) {
      return;
    }

    const { entries: numberedEntries, assignedById } = assignSequentialReceiptNumbers(
      targetEntries.map(e => e.id),
      entries
    );
    const entriesWithNumbers = targetEntries.map(e => ({
      ...e,
      receiptNumber: assignedById[e.id] || e.receiptNumber || '',
    }));

    try {
      setIsGeneratingBatchPdf(true);
      const {
        fetchOfficialReceiptTemplateBytes,
        generateBatchDonationReceiptsPdf,
        generateSingleDonationReceiptPdf,
      } = await import('../utils/donationPdf');
      const templateBytes = await fetchOfficialReceiptTemplateBytes();

      const pdfBytes =
        mode === 'single'
          ? await generateSingleDonationReceiptPdf(entriesWithNumbers[0], clubSettings, templateBytes)
          : await generateBatchDonationReceiptsPdf(entriesWithNumbers, clubSettings, templateBytes);

      setEntries(prev =>
        prev.map(e =>
          assignedById[e.id] && !e.receiptNumber ? { ...e, receiptNumber: assignedById[e.id] } : e
        )
      );

      const fileName =
        mode === 'single'
          ? buildReceiptPdfFileName(entriesWithNumbers[0], {
              isDuplicate: entriesWithNumbers[0].status === 'erledigt',
            })
          : `SZI_Spendenbescheinigungen_Sammel_${new Date().getFullYear()}.pdf`;
      downloadBlobFile(new Uint8Array(pdfBytes), 'application/pdf', fileName);

      setLastGeneratedMode(mode);
      setLastGeneratedReceiptIds(
        pruneGeneratedReceiptIds(
          entriesWithNumbers.map(e => e.id),
          numberedEntries
        )
      );
      showToast(
        'success',
        mode === 'single'
          ? `Einzel-PDF für ${entriesWithNumbers[0].name} (${entriesWithNumbers[0].receiptNumber}) erstellt!`
          : `Sammel-PDF mit ${entriesWithNumbers.length} Spendenbescheinigung(en) erstellt – jetzt ausdrucken & handschriftlich unterschreiben!`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unbekannter Fehler bei PDF-Erstellung.';
      showToast('error', msg);
    } finally {
      setIsGeneratingBatchPdf(false);
    }
  };

  const handleOpenReceiptEmailModal = (entry: DonationEntry) => {
    if (!validateEntriesForReceipt([entry], { confirmAlreadyIssued: false })) {
      return;
    }
    setReceiptEmailEntryId(entry.id);
  };

  const handlePreviewSent = (
    entryId: string,
    patch: { receiptNumber: string; email: string; previewSentAt?: string }
  ) => {
    const targetEntry = entries.find(e => e.id === entryId);
    const targetName = targetEntry?.name || 'Spender';
    const isDone = targetEntry?.status === 'erledigt';
    setEntries(prev =>
      prev.map(e =>
        e.id === entryId
          ? {
              ...e,
              email: patch.email || e.email,
              receiptNumber: e.receiptNumber?.trim() ? e.receiptNumber : patch.receiptNumber,
              ...(patch.previewSentAt ? { previewSentAt: patch.previewSentAt } : {}),
            }
          : e
      )
    );
    showToast(
      'success',
      isDone
        ? `Zweitschrift-PDF für ${targetName} (${patch.receiptNumber}) erstellt.`
        : patch.previewSentAt
          ? `Vorabkopie-PDF für ${targetName} (${patch.receiptNumber}) heruntergeladen. Nach dem E-Mail-Versand bitte Original ausdrucken, unterschreiben und per Post verschicken.`
          : `PDF für ${targetName} (${patch.receiptNumber}) heruntergeladen.`
    );
  };

  const handleGenerateBatchReceiptsPdf = async () => {
    await generateReceiptPdfsForEntries(selectedReceiptEntries, 'batch');
  };

  const handleMarkGeneratedAsDone = () => {
    const idSet = new Set(lastGeneratedReceiptIds);
    setEntries(prev =>
      prev.map(e =>
        idSet.has(e.id) && isReceiptEligible(e)
          ? { ...e, status: 'erledigt', selected: false }
          : e
      )
    );
    setLastGeneratedReceiptIds([]);
    showToast('success', 'Erstellte Spendenbescheinigungen als „Bescheinigt / Erledigt“ markiert und abgewählt.');
  };

  const handleDirectTablePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    const text = e.clipboardData.getData('text/plain');
    if (text && (text.includes('\t') || text.includes('\n'))) {
      e.preventDefault();
      setPasteInitialText(text);
      setIsPasteModalOpen(true);
    }
  };

  const getStatusBadgeClasses = (status: DonationWorkflowStatus): string => {
    switch (status) {
      case 'verzicht':
      case 'bereit':
        return 'bg-emerald-50 text-emerald-800 border-emerald-200';
      case 'auszahlung':
        return 'bg-sky-50 text-sky-800 border-sky-200';
      case 'versendet':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'erledigt':
        return 'bg-purple-50 text-purple-800 border-purple-200';
      default:
        return 'bg-stone-100 text-stone-700 border-stone-200';
    }
  };

  return (
    <div onPaste={handleDirectTablePaste}>
      <div className="space-y-5">
      {/* Steuerungs- und Aktionsleiste */}
      <div className="bg-white rounded-2xl border border-[#DFD0F2] p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#261420] flex items-center gap-2">
            <span>Ehrenamts- & Übungsleiterpauschalen sowie Spendenbescheinigungen</span>
            <span className="text-[11px] bg-[#F7F3FB] text-[#572986] border border-[#DFD0F2] px-2 py-0.5 rounded-full font-semibold">
              Nur im RAM • BMF Anlage 3
            </span>
          </h2>
          <p className="text-xs text-stone-500 mt-0.5">
            Tabelle erfassen oder einfügen (nur im Arbeitsspeicher) → Erklärung per Direkt-Link verschicken → Sammel-/Einzel-PDF oder Auszahlungs-CSV exportieren → vor dem Schließen ggf. per „Stand sichern“ speichern.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setPasteInitialText('');
              setIsPasteModalOpen(true);
            }}
            className="bg-[#9565C8] hover:bg-[#824EBB] text-white font-bold px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <ClipboardPaste className="w-4 h-4" />
            <span>Aus Tabelle einfügen</span>
          </button>

          <button
            type="button"
            onClick={handleAddBlankRow}
            className="border border-stone-300 hover:bg-stone-50 text-stone-800 font-semibold px-3 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>+ Zeile</span>
          </button>

          <button
            type="button"
            onClick={handleLoadDemo}
            className="bg-[#FEFCE8] hover:bg-[#FDE68A] text-[#7A6000] border border-[#FDE68A] font-semibold px-3 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-[#EFC415]" />
            <span>Demodaten laden</span>
          </button>

          {rawMembers.length > 0 && (
            <button
              type="button"
              onClick={handleEnrichFromMembers}
              className="border border-[#DFD0F2] bg-[#FAF8FC] hover:bg-[#F1E9FA] text-[#572986] font-semibold px-3 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
              title="Fehlende Adressen, E-Mails und IBANs aus der geladenen Mitglieder-CSV ergänzen"
            >
              <Users className="w-4 h-4" />
              <span>Mitgliederdaten abgleichen ({rawMembers.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowSettingsPanel(prev => !prev)}
            className={`border px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              taxValidityWarning
                ? 'border-amber-300 bg-amber-50 text-amber-900'
                : showSettingsPanel
                ? 'border-[#9565C8] bg-[#F7F3FB] text-[#572986]'
                : 'border-stone-300 hover:bg-stone-50 text-stone-700'
            }`}
          >
            <Landmark className="w-4 h-4" />
            <span>Vereins- & Finanzamtsdaten</span>
            {taxValidityWarning && <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />}
          </button>

          <button
            type="button"
            onClick={handleExportWorkspaceJson}
            disabled={entries.length === 0}
            className="border border-stone-300 hover:bg-stone-50 disabled:opacity-40 text-stone-700 font-medium px-3 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
            title="Aktuelle Liste als JSON-Datei für später sichern"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Stand sichern</span>
          </button>

          <button
            type="button"
            onClick={() => workspaceFileInputRef.current?.click()}
            className="border border-stone-300 hover:bg-stone-50 text-stone-700 font-medium px-3 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
            title="Gesicherten Arbeitsstand (.json) laden"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Stand laden</span>
          </button>
          <input
            ref={workspaceFileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportWorkspaceJson}
            className="hidden"
          />
        </div>
      </div>

      {/* Hinweis zu älteren Klartextdaten im localStorage */}
      {hasLegacyStorage && (
        <div className="rounded-xl p-3.5 text-xs border bg-amber-50 border-amber-300 text-amber-950 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              <strong>Datenschutz-Update:</strong> Im lokalen Browser-Speicher (<code>localStorage</code>) liegen noch ältere Klartext-Vorgänge. Vorgangslisten werden jetzt nur noch flüchtig im Arbeitsspeicher (RAM) gehalten.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleMigrateLegacyStorage}
              className="px-3 py-1.5 rounded-lg bg-[#9565C8] hover:bg-[#824EBB] text-white font-bold cursor-pointer"
            >
              In RAM übernehmen &amp; Speicher bereinigen
            </button>
            <button
              type="button"
              onClick={handleDiscardLegacyStorage}
              className="px-3 py-1.5 rounded-lg border border-amber-400 bg-white hover:bg-amber-100 text-amber-950 font-semibold cursor-pointer"
            >
              Altdaten löschen
            </button>
          </div>
        </div>
      )}

      {/* Meldungsbanner */}
      {toastMsg && (
        <div
          className={`rounded-xl p-3.5 text-xs font-semibold border flex flex-wrap items-center justify-between gap-2 ${
            toastMsg.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {toastMsg.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{toastMsg.text}</span>
          </div>
        </div>
      )}

      {/* Persistentes Bestätigungs-Banner nach Sammel-PDF-Erzeugung */}
      {lastGeneratedReceiptIds.length > 0 && (
        <div className="rounded-xl p-3.5 text-xs font-semibold border bg-[#F7F3FB] border-[#9565C8] text-[#261420] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 text-[#7042A6] shrink-0" />
            <span>
              {lastGeneratedReceiptIds.length} Spendenbescheinigung(en) als{' '}
              {lastGeneratedMode === 'single' ? 'Einzel-PDF' : 'Sammel-PDF'} erzeugt. Nach dem
              Ausdrucken &amp; Unterschreiben direkt als erledigt markieren?
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleMarkGeneratedAsDone}
              className="bg-[#9565C8] hover:bg-[#824EBB] text-white px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
            >
              Als „Bescheinigt / Erledigt“ markieren
            </button>
            <button
              type="button"
              onClick={() => setLastGeneratedReceiptIds([])}
              className="p-1 rounded-lg text-stone-500 hover:bg-white cursor-pointer"
              title="Hinweis schließen"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Warnbanner bei fehlenden, abgelaufenen oder Muster-Stammdaten wenn Panel eingeklappt ist */}
      {!showSettingsPanel &&
        (clubReceiptErrors.length > 0 || taxValidityWarning || clubPlaceholderWarnings.length > 0) && (
          <div className="rounded-xl p-3.5 text-xs border bg-amber-50 border-amber-300 text-amber-900 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                {clubReceiptErrors.length > 0 && (
                  <p>Stammdaten unvollständig ({clubReceiptErrors.join(', ')}).</p>
                )}
                {taxValidityWarning && <p>{taxValidityWarning}</p>}
                {clubPlaceholderWarnings.length > 0 && (
                  <p>
                    <strong>Muster-Stammdaten aktiv:</strong> {clubPlaceholderWarnings.join(', ')}.
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowSettingsPanel(true)}
              className="px-3 py-1.5 rounded-lg bg-amber-200/80 hover:bg-amber-200 text-amber-950 font-bold cursor-pointer shrink-0"
            >
              Stammdaten prüfen
            </button>
          </div>
        )}

      {/* Einklappbare Vereins- & Finanzamtsdaten */}
      {showSettingsPanel && (
        <ClubTaxSettingsPanel settings={clubSettings} onSave={onSaveClubSettings} />
      )}

      {/* Leerzustand vs. Arbeitstabelle */}
      {entries.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-sm border border-[#DFD0F2] p-8 sm:p-12 text-center max-w-2xl mx-auto my-6 space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-[#F7F3FB] border border-[#DFD0F2] flex items-center justify-center mx-auto text-[#7042A6]">
            <FileCheck2 className="w-8 h-8" />
          </div>
          <div>
            <h3 className="text-xl font-bold text-[#261420]">
              Noch keine Pauschalen oder Spenden erfasst
            </h3>
            <p className="text-sm text-stone-600 mt-2 max-w-lg mx-auto">
              Kopiere Zeilen aus deiner Excel-/Google-Tabelle (Name, Betrag, Art) direkt hier hinein oder lade unsere Demodaten, um den kompletten Ablauf direkt durchzutesten.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setIsPasteModalOpen(true)}
              className="bg-[#9565C8] hover:bg-[#824EBB] text-white font-semibold px-5 py-3 rounded-xl text-sm flex items-center gap-2 shadow-sm cursor-pointer"
            >
              <ClipboardPaste className="w-4 h-4" />
              <span>Aus Excel / Tabelle einfügen</span>
            </button>
            <button
              type="button"
              onClick={handleLoadDemo}
              className="bg-[#FEFCE8] hover:bg-[#FDE68A] text-[#7A6000] border border-[#FDE68A] font-semibold px-5 py-3 rounded-xl text-sm flex items-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-[#EFC415]" />
              <span>Demodaten laden</span>
            </button>
            <button
              type="button"
              onClick={handleAddBlankRow}
              className="border border-stone-300 hover:bg-stone-50 text-stone-700 font-semibold px-5 py-3 rounded-xl text-sm flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Leere Zeile anlegen</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* KPI-Karten */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === 'open' ? 'all' : 'open')}
              className={`bg-white rounded-2xl border p-4 text-left transition cursor-pointer ${
                statusFilter === 'open'
                  ? 'border-[#9565C8] ring-2 ring-[#DFD0F2]'
                  : 'border-[#DFD0F2] hover:border-[#9565C8]'
              }`}
            >
              <div className="text-xs text-stone-500 font-medium">Offen / Versendet</div>
              <div className="text-xl font-bold text-[#261420] mt-1 font-mono">
                {stats.openSum.toFixed(2).replace('.', ',')} €
              </div>
              <div className="text-[11px] text-stone-500 mt-0.5">{stats.openCount} Personen</div>
            </button>

            <button
              type="button"
              onClick={() =>
                setStatusFilter(statusFilter === 'receipt_ready' ? 'all' : 'receipt_ready')
              }
              className={`bg-white rounded-2xl border p-4 text-left transition cursor-pointer ${
                statusFilter === 'receipt_ready'
                  ? 'border-emerald-500 ring-2 ring-emerald-200'
                  : 'border-[#DFD0F2] hover:border-emerald-400'
              }`}
            >
              <div className="text-xs text-emerald-700 font-semibold">
                Spendenbescheinigung (Verzicht + Geldspende)
              </div>
              <div className="text-xl font-bold text-emerald-800 mt-1 font-mono">
                {stats.receiptSum.toFixed(2).replace('.', ',')} €
              </div>
              <div className="text-[11px] text-emerald-700/80 mt-0.5">
                {stats.receiptCount} Bescheinigungen
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                setStatusFilter(statusFilter === 'auszahlung' ? 'all' : 'auszahlung')
              }
              className={`bg-white rounded-2xl border p-4 text-left transition cursor-pointer ${
                statusFilter === 'auszahlung'
                  ? 'border-sky-500 ring-2 ring-sky-200'
                  : 'border-[#DFD0F2] hover:border-sky-400'
              }`}
            >
              <div className="text-xs text-sky-700 font-semibold">
                Auszahlungen (Überweisung)
              </div>
              <div className="text-xl font-bold text-sky-800 mt-1 font-mono">
                {stats.payoutSum.toFixed(2).replace('.', ',')} €
              </div>
              <div className="text-[11px] text-sky-700/80 mt-0.5">
                {stats.payoutCount} Auszahlungen
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className="bg-white rounded-2xl border border-[#DFD0F2] p-4 text-left hover:border-[#9565C8] transition cursor-pointer"
            >
              <div className="text-xs text-stone-500 font-medium">Gesamtvolumen</div>
              <div className="text-xl font-bold text-[#572986] mt-1 font-mono">
                {stats.totalSum.toFixed(2).replace('.', ',')} €
              </div>
              <div className="text-[11px] text-stone-500 mt-0.5">{stats.totalCount} Einträge</div>
            </button>
          </div>

          {/* Filter & Suche */}
          <div className="bg-white rounded-2xl border border-[#DFD0F2] p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Suchen nach Name, Tätigkeit, E-Mail..."
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-stone-300 rounded-xl bg-stone-50 focus:bg-white focus:border-[#9565C8] outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setPrivacyMode(prev => !prev);
                  setRevealedIbanIds(new Set());
                }}
                className={`px-2.5 py-1 rounded-lg font-medium border cursor-pointer transition flex items-center gap-1.5 ${
                  privacyMode
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                    : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                }`}
                title={
                  privacyMode
                    ? 'Datenschutz aktiv (IBANs maskiert). Klicken für Klartextansicht.'
                    : 'Datenschutz aus (IBANs sichtbar).'
                }
              >
                {privacyMode ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Datenschutz aktiv</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5 text-stone-600" />
                    <span>Datenschutz aus</span>
                  </>
                )}
              </button>
              {(
                [
                  ['all', 'Alle'],
                  ['entwurf', 'Entwurf'],
                  ['versendet', 'Versendet'],
                  ['verzicht', 'Verzicht'],
                  ['bereit', 'Geldspende'],
                  ['auszahlung', 'Auszahlung'],
                  ['erledigt', 'Erledigt'],
                ] as [StatusFilter, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`px-2.5 py-1 rounded-lg font-medium border cursor-pointer transition ${
                    statusFilter === key
                      ? 'bg-[#261420] text-white border-[#261420]'
                      : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Editierbare Vorgangstabelle */}
          <div className="bg-white rounded-2xl border border-[#DFD0F2] shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#FAF8FC] border-b border-[#DFD0F2] text-stone-600 uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-2.5 px-3 w-8">
                      <input
                        type="checkbox"
                        checked={
                          filteredEntries.length > 0 &&
                          filteredEntries.every(e => e.selected)
                        }
                        onChange={e => handleSelectAllFiltered(e.target.checked)}
                        title="Alle sichtbaren auswählen"
                      />
                    </th>
                    <th className="py-2.5 px-2 min-w-[180px]">Name & Hinweise</th>
                    <th className="py-2.5 px-2 min-w-[175px]">Art</th>
                    <th className="py-2.5 px-2 w-28 text-right">Betrag (€)</th>
                    <th className="py-2.5 px-2 min-w-[230px]">Tätigkeit / Zeitraum & Grundlage</th>
                    <th className="py-2.5 px-2 min-w-[135px]">Datum / Verzicht</th>
                    <th className="py-2.5 px-2 min-w-[175px]">Status / Rückmeldung</th>
                    <th className="py-2.5 px-3 text-right w-32">Aktionen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {filteredEntries.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 px-4 text-center text-xs text-stone-500">
                        Keine Einträge für den aktuellen Filter/Suchbegriff gefunden.
                      </td>
                    </tr>
                  )}
                  {filteredEntries.map(entry => {
                    const isExpanded = expandedIds.has(entry.id);
                    const receiptErrors = isReceiptEligible(entry)
                      ? getEntryReceiptErrors(entry)
                      : [];
                    const missingAddress = !entry.street.trim() || !entry.zipCity.trim();
                    const missingWaiverDate =
                      entry.type !== 'geldspende' &&
                      (entry.status === 'verzicht' || entry.status === 'erledigt') &&
                      !entry.waiverDate.trim();
                    const extraReceiptErrors = receiptErrors.filter(
                      err =>
                        !(missingAddress && err === 'Vollständige Anschrift fehlt') &&
                        !(missingWaiverDate && err === 'Verzichtsdatum fehlt')
                    );
                    const missingPayoutIban =
                      entry.status === 'auszahlung' && !isRealSepaIban(entry.iban);
                    const limitWarning = allowanceWarnings[entry.id];

                    return (
                      <React.Fragment key={entry.id}>
                        <tr className="hover:bg-stone-50/70 align-top">
                          <td className="py-2.5 px-3">
                            <input
                              type="checkbox"
                              checked={entry.selected}
                              onChange={e =>
                                handleUpdateRow(entry.id, { selected: e.target.checked })
                              }
                            />
                          </td>

                          {/* Name + Warnungen */}
                          <td className="py-2 px-2 space-y-1">
                            <input
                              type="text"
                              value={entry.name}
                              onChange={e =>
                                handleUpdateRow(entry.id, { name: e.target.value })
                              }
                              placeholder="Vor- und Nachname"
                              className="w-full font-semibold text-stone-900 p-1.5 border border-stone-200 rounded-lg bg-white focus:border-[#9565C8] outline-none"
                            />
                            <div className="flex flex-wrap gap-1">
                              {missingAddress && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleExpand(entry.id)}
                                  className="text-[10px] bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded cursor-pointer"
                                >
                                  Anschrift fehlt
                                </button>
                              )}
                              {entry.type !== 'geldspende' && !(entry.claimBasis || '').trim() && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleExpand(entry.id)}
                                  className="text-[10px] bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded cursor-pointer"
                                  title="Anspruchsgrundlage (z. B. Ausschussbeschluss oder Vertrag) ergänzen"
                                >
                                  Grundlage fehlt
                                </button>
                              )}
                              {missingPayoutIban && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleExpand(entry.id)}
                                  className="text-[10px] bg-rose-50 text-rose-700 border border-rose-200 px-1.5 py-0.5 rounded cursor-pointer"
                                >
                                  IBAN fehlt
                                </button>
                              )}
                              {limitWarning && (
                                <span
                                  className="text-[10px] bg-rose-50 text-rose-800 border border-rose-200 px-1.5 py-0.5 rounded flex items-center gap-0.5"
                                  title={limitWarning}
                                >
                                  <AlertTriangle className="w-3 h-3" />
                                  Freibetrag!
                                </span>
                              )}
                              {missingWaiverDate && (
                                <span
                                  className="text-[10px] bg-rose-50 text-rose-700 border border-rose-200 px-1.5 py-0.5 rounded"
                                  title="Für Aufwandsspenden ist das Datum der unterschriebenen Verzichtserklärung steuerlich als Tag der Zuwendung zwingend erforderlich."
                                >
                                  Verzichtsdatum fehlt
                                </span>
                              )}
                              {extraReceiptErrors.length > 0 && (
                                <span
                                  className="text-[10px] bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded"
                                  title={extraReceiptErrors.join(', ')}
                                >
                                  {extraReceiptErrors[0]}
                                </span>
                              )}
                              {entry.receiptNumber && (
                                <span
                                  className="text-[10px] font-mono bg-purple-50 text-purple-800 border border-purple-200 px-1.5 py-0.5 rounded"
                                  title="Vergebene Belegnummer der Zuwendungsbestätigung"
                                >
                                  {entry.receiptNumber}
                                </span>
                              )}
                              {entry.previewSentAt && entry.status !== 'erledigt' && (
                                <span
                                  className="text-[10px] bg-sky-50 text-sky-800 border border-sky-200 px-1.5 py-0.5 rounded"
                                  title={`Unterschriftslose Vorabkopie am ${entry.previewSentAt} per E-Mail versendet – Originaldruck & Postversand noch offen`}
                                >
                                  Vorab gemailt ({entry.previewSentAt})
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Art */}
                          <td className="py-2 px-2">
                            <select
                              value={entry.type}
                              onChange={e =>
                                handleUpdateRow(entry.id, {
                                  type: e.target.value as DonationEntryType,
                                })
                              }
                              className="w-full p-1.5 border border-stone-200 rounded-lg bg-white text-xs"
                            >
                              <option value="uebungsleiter">
                                {DONATION_TYPE_LABELS.uebungsleiter}
                              </option>
                              <option value="ehrenamt">
                                {DONATION_TYPE_LABELS.ehrenamt}
                              </option>
                              <option value="geldspende">
                                {DONATION_TYPE_LABELS.geldspende}
                              </option>
                            </select>
                          </td>

                          {/* Betrag */}
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={entry.amount}
                              onChange={e =>
                                handleUpdateRow(entry.id, {
                                  amount: Math.max(0, Number.parseFloat(e.target.value) || 0),
                                })
                              }
                              className="w-full text-right font-mono font-bold p-1.5 border border-stone-200 rounded-lg bg-white"
                            />
                          </td>

                          {/* Tätigkeit / Zeitraum & Anspruchsgrundlage */}
                          <td className="py-2 px-2 space-y-1">
                            <input
                              type="text"
                              value={entry.activity}
                              onChange={e =>
                                handleUpdateRow(entry.id, { activity: e.target.value })
                              }
                              placeholder={
                                entry.type === 'geldspende'
                                  ? 'Verwendungszweck'
                                  : 'Tätigkeit (z. B. 1. Vorstand)'
                              }
                              className="w-full p-1.5 border border-stone-200 rounded-lg bg-white"
                            />
                            {entry.type !== 'geldspende' && (
                              <div className="flex gap-1">
                                <input
                                  type="text"
                                  value={entry.billingYear || ''}
                                  onChange={e =>
                                    handleUpdateRow(entry.id, { billingYear: e.target.value })
                                  }
                                  placeholder="Jahr"
                                  title="Abrechnungsjahr / Zeitraum (z. B. 2026)"
                                  className="w-16 font-mono p-1 border border-stone-200 rounded-lg bg-stone-50 focus:bg-white text-[11px]"
                                />
                                <input
                                  type="text"
                                  list="szi-claim-basis-presets"
                                  value={entry.claimBasis || ''}
                                  onChange={e =>
                                    handleUpdateRow(entry.id, { claimBasis: e.target.value })
                                  }
                                  placeholder="Anspruchsgrundlage"
                                  title="Beschluss oder Vertrag (z. B. Ausschussbeschluss, Übungsleitervertrag)"
                                  className="flex-1 min-w-0 p-1 border border-stone-200 rounded-lg bg-stone-50 focus:bg-white text-[11px]"
                                />
                              </div>
                            )}
                          </td>

                          {/* Datum / Fälligkeit / Verzichtsdatum */}
                          <td className="py-2 px-2 space-y-1">
                            <input
                              type="text"
                              value={entry.date}
                              onChange={e =>
                                handleUpdateRow(entry.id, { date: e.target.value })
                              }
                              placeholder="TT.MM.JJJJ"
                              title={
                                entry.type === 'geldspende'
                                  ? 'Tag des Spendeneingangs'
                                  : 'Datum von Beschluss oder Vertrag (Anspruchsgrundlage)'
                              }
                              className="w-full font-mono p-1.5 border border-stone-200 rounded-lg bg-white text-[11px]"
                            />
                            {entry.type !== 'geldspende' && (entry.dueDate || '').trim() && (
                              <div
                                className="text-[10px] font-mono text-stone-600 px-1"
                                title="Hinterlegtes Fälligkeitsdatum (erscheint als „Fällig am“)"
                              >
                                Fällig: {entry.dueDate}
                              </div>
                            )}
                            {entry.type !== 'geldspende' &&
                              (entry.status === 'verzicht' || entry.status === 'erledigt') && (
                                <input
                                  type="text"
                                  value={entry.waiverDate}
                                  onChange={e =>
                                    handleUpdateRow(entry.id, { waiverDate: e.target.value })
                                  }
                                  placeholder="Verzicht TT.MM.JJJJ"
                                  title="Datum der unterschriebenen Verzichtserklärung (erscheint als Tag der Zuwendung auf der Spendenbescheinigung)"
                                  className="w-full font-mono p-1 border border-emerald-300 rounded-lg bg-emerald-50/40 text-[11px]"
                                />
                              )}
                          </td>

                          {/* Status & Schnellwahl */}
                          <td className="py-2 px-2 space-y-1">
                            <select
                              value={entry.status}
                              onChange={e =>
                                handleUpdateRow(entry.id, {
                                  status: e.target.value as DonationWorkflowStatus,
                                })
                              }
                              className={`w-full p-1.5 border rounded-lg text-xs font-semibold ${getStatusBadgeClasses(
                                entry.status
                              )}`}
                            >
                              {entry.type === 'geldspende' ? (
                                <>
                                  <option value="bereit">{DONATION_STATUS_LABELS.bereit}</option>
                                  <option value="erledigt">{DONATION_STATUS_LABELS.erledigt}</option>
                                  {entry.status !== 'bereit' && entry.status !== 'erledigt' && (
                                    <option value={entry.status}>{DONATION_STATUS_LABELS[entry.status]}</option>
                                  )}
                                </>
                              ) : (
                                <>
                                  <option value="entwurf">{DONATION_STATUS_LABELS.entwurf}</option>
                                  <option value="versendet">{DONATION_STATUS_LABELS.versendet}</option>
                                  <option value="auszahlung">{DONATION_STATUS_LABELS.auszahlung}</option>
                                  <option value="verzicht">{DONATION_STATUS_LABELS.verzicht}</option>
                                  <option value="erledigt">{DONATION_STATUS_LABELS.erledigt}</option>
                                  {entry.status === 'bereit' && (
                                    <option value="bereit">{DONATION_STATUS_LABELS.bereit}</option>
                                  )}
                                </>
                              )}
                            </select>

                            {entry.type !== 'geldspende' &&
                              (entry.status === 'entwurf' || entry.status === 'versendet') && (
                                <div className="flex gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateRow(entry.id, { status: 'auszahlung' })
                                    }
                                    className="flex-1 text-[10px] py-0.5 rounded border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-800 font-semibold cursor-pointer"
                                  >
                                    Auszahlung
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateRow(entry.id, { status: 'verzicht' })
                                    }
                                    className="flex-1 text-[10px] py-0.5 rounded border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold cursor-pointer"
                                  >
                                    Verzicht
                                  </button>
                                </div>
                              )}
                          </td>

                          {/* Aktionen */}
                          <td className="py-2 px-3">
                            <div className="flex items-center justify-end gap-1">
                              {isReceiptEligible(entry) && (
                                <>
                                  <button
                                    type="button"
                                    disabled={isGeneratingBatchPdf}
                                    onClick={() => handleOpenReceiptEmailModal(entry)}
                                    className={`p-1.5 rounded-lg cursor-pointer disabled:opacity-40 ${
                                      isValidRequiredEmail(entry.email)
                                        ? 'text-sky-700 hover:bg-sky-50'
                                        : 'text-amber-600 hover:bg-amber-50'
                                    }`}
                                    title={
                                      entry.status === 'erledigt'
                                        ? isValidRequiredEmail(entry.email)
                                          ? 'Zweitschrift der Zuwendungsbestätigung per E-Mail senden (PDF + Mail)'
                                          : 'Zweitschrift per E-Mail senden (E-Mail-Adresse im Dialog oder Detailbereich ergänzen)'
                                        : isValidRequiredEmail(entry.email)
                                          ? 'Vorabkopie der Zuwendungsbestätigung per E-Mail senden (PDF + Mail)'
                                          : 'Vorabkopie per E-Mail senden (E-Mail-Adresse im Dialog oder Detailbereich ergänzen)'
                                    }
                                  >
                                    <Mail className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isGeneratingBatchPdf}
                                    onClick={() => generateReceiptPdfsForEntries([entry], 'single')}
                                    className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-50 cursor-pointer disabled:opacity-40"
                                    title="Einzel-PDF Spendenbescheinigung für diese Person herunterladen"
                                  >
                                    <FileDown className="w-4 h-4" />
                                  </button>
                                </>
                              )}
                              {entry.type !== 'geldspende' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSendFocusEntryId(entry.id);
                                    setIsSendModalOpen(true);
                                  }}
                                  className="p-1.5 rounded-lg text-[#7042A6] hover:bg-[#F7F3FB] cursor-pointer"
                                  title="Persönlichen Direkt-Link versenden"
                                >
                                  <Link2 className="w-4 h-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleToggleExpand(entry.id)}
                                className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 cursor-pointer"
                                title="Anschrift, E-Mail & IBAN bearbeiten"
                              >
                                {isExpanded ? (
                                  <ChevronUp className="w-4 h-4" />
                                ) : (
                                  <ChevronDown className="w-4 h-4" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteRow(entry.id)}
                                className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Zeile löschen"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>

                        {/* Aufklappbare Detailzeile für Anschrift, E-Mail, IBAN, Notiz */}
                        {isExpanded && (
                          <tr className="bg-[#FAF8FC]/70">
                            <td colSpan={8} className="px-4 py-3 border-t border-stone-100">
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
                                <div>
                                  <label className="block text-[10px] font-semibold text-stone-500 mb-0.5">
                                    Straße & Nr (für PDF)
                                  </label>
                                  <input
                                    type="text"
                                    value={entry.street}
                                    onChange={e =>
                                      handleUpdateRow(entry.id, { street: e.target.value })
                                    }
                                    placeholder="Musterstraße 1"
                                    className="w-full p-1.5 border border-stone-300 rounded-lg bg-white text-xs"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-semibold text-stone-500 mb-0.5">
                                    PLZ & Ort (für PDF)
                                  </label>
                                  <input
                                    type="text"
                                    value={entry.zipCity}
                                    onChange={e =>
                                      handleUpdateRow(entry.id, { zipCity: e.target.value })
                                    }
                                    placeholder="88456 Ingoldingen"
                                    className="w-full p-1.5 border border-stone-300 rounded-lg bg-white text-xs"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-semibold text-stone-500 mb-0.5">
                                    E-Mail (Direkt-Link &amp; Vorab-PDF)
                                  </label>
                                  <input
                                    type="email"
                                    value={entry.email}
                                    onChange={e =>
                                      handleUpdateRow(entry.id, { email: e.target.value })
                                    }
                                    placeholder="name@example.com"
                                    className="w-full p-1.5 border border-stone-300 rounded-lg bg-white text-xs"
                                  />
                                </div>
                                <div>
                                  <div className="flex items-center justify-between mb-0.5">
                                    <label className="block text-[10px] font-semibold text-stone-500">
                                      IBAN (für Auszahlung)
                                    </label>
                                    {privacyMode && entry.iban.trim() && (
                                      <button
                                        type="button"
                                        onClick={() => handleToggleRevealIban(entry.id)}
                                        className="text-[10px] text-[#7042A6] hover:underline flex items-center gap-0.5 cursor-pointer"
                                      >
                                        {revealedIbanIds.has(entry.id) ? (
                                          <>
                                            <EyeOff className="w-3 h-3" />
                                            <span>Maskieren</span>
                                          </>
                                        ) : (
                                          <>
                                            <Eye className="w-3 h-3" />
                                            <span>Aufdecken</span>
                                          </>
                                        )}
                                      </button>
                                    )}
                                  </div>
                                  {privacyMode && entry.iban.trim() && !revealedIbanIds.has(entry.id) ? (
                                    <button
                                      type="button"
                                      onClick={() => handleToggleRevealIban(entry.id)}
                                      className="w-full p-1.5 border border-stone-300 rounded-lg bg-stone-50 font-mono text-xs text-left text-stone-700 hover:bg-white cursor-pointer"
                                      title="Klicken zum Aufdecken und Bearbeiten"
                                    >
                                      {maskIBAN(entry.iban)}
                                    </button>
                                  ) : (
                                    <input
                                      type="text"
                                      value={entry.iban}
                                      onFocus={() => ensureIbanRevealed(entry.id)}
                                      onChange={e => {
                                        ensureIbanRevealed(entry.id);
                                        handleUpdateRow(entry.id, { iban: e.target.value });
                                      }}
                                      placeholder="DE..."
                                      className="w-full p-1.5 border border-stone-300 rounded-lg bg-white font-mono text-xs"
                                    />
                                  )}
                                </div>
                                <div>
                                  <label className="block text-[10px] font-semibold text-stone-500 mb-0.5">
                                    Notiz / Rückmeldungs-Vermerk
                                  </label>
                                  <input
                                    type="text"
                                    value={entry.notes}
                                    onChange={e =>
                                      handleUpdateRow(entry.id, { notes: e.target.value })
                                    }
                                    placeholder="z. B. Verzicht per PDF am 15.11. erhalten"
                                    className="w-full p-1.5 border border-stone-300 rounded-lg bg-white text-xs"
                                  />
                                </div>
                              </div>
                              {entry.type !== 'geldspende' && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs mt-2.5 pt-2.5 border-t border-stone-200/70">
                                  <div>
                                    <label className="block text-[10px] font-semibold text-stone-500 mb-0.5">
                                      Abrechnungsjahr / Zeitraum
                                    </label>
                                    <input
                                      type="text"
                                      value={entry.billingYear || ''}
                                      onChange={e =>
                                        handleUpdateRow(entry.id, { billingYear: e.target.value })
                                      }
                                      placeholder="z. B. 2026"
                                      className="w-full p-1.5 border border-stone-300 rounded-lg bg-white font-mono text-xs"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-semibold text-stone-500 mb-0.5">
                                      Anspruchsgrundlage (Beschluss / Vertrag)
                                    </label>
                                    <input
                                      type="text"
                                      list="szi-claim-basis-presets"
                                      value={entry.claimBasis || ''}
                                      onChange={e =>
                                        handleUpdateRow(entry.id, { claimBasis: e.target.value })
                                      }
                                      placeholder="z. B. Ausschussbeschluss"
                                      className="w-full p-1.5 border border-stone-300 rounded-lg bg-white text-xs"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-semibold text-stone-500 mb-0.5">
                                      Datum Beschluss / Vertrag
                                    </label>
                                    <input
                                      type="text"
                                      value={entry.date}
                                      onChange={e =>
                                        handleUpdateRow(entry.id, { date: e.target.value })
                                      }
                                      placeholder="TT.MM.JJJJ"
                                      className="w-full p-1.5 border border-stone-300 rounded-lg bg-white font-mono text-xs"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-semibold text-stone-500 mb-0.5">
                                      Fällig am (optional, nur falls vereinbart)
                                    </label>
                                    <input
                                      type="text"
                                      value={entry.dueDate || ''}
                                      onChange={e =>
                                        handleUpdateRow(entry.id, { dueDate: e.target.value })
                                      }
                                      placeholder="TT.MM.JJJJ (leer lassen wenn offen)"
                                      className="w-full p-1.5 border border-stone-300 rounded-lg bg-white font-mono text-xs"
                                    />
                                  </div>
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Platzhalter für die fixierte Export-Fußleiste, damit die letzte Zeile nicht verdeckt wird */}
          <div className="h-36 sm:h-24" aria-hidden="true" />
        </>
      )}
      </div>

      {/* Sticky Bottom Export Bar */}
      {entries.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 bg-[#261420]/95 backdrop-blur-md text-white border-t-2 border-[#AC8AD7] shadow-2xl p-4 z-40">
            <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-xs sm:text-sm">
                <span className="font-bold text-white">
                  {selectedReceiptEntries.length} Spendenbescheinigung(en)
                </span>{' '}
                ausgewählt ({validSelectedReceipts.length} vollständig) • Auszahlungen:{' '}
                <span className="text-[#EFC415] font-mono font-bold">
                  {stats.payoutCount} ({stats.payoutSum.toFixed(2).replace('.', ',')} €)
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setSendFocusEntryId(null);
                    setIsSendModalOpen(true);
                  }}
                  className="border border-[#572986] hover:bg-[#361B2E] text-[#E4D5F7] font-semibold px-4 py-2.5 rounded-xl text-xs sm:text-sm flex items-center gap-2 cursor-pointer"
                >
                  <Send className="w-4 h-4 text-[#AC8AD7]" />
                  <span>Erklärung versenden (Direkt-Link)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsPayoutModalOpen(true)}
                  className="bg-[#361B2E] border border-[#EFC415] hover:bg-[#48233D] text-[#FEFCE8] font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm flex items-center gap-2 cursor-pointer"
                >
                  <Banknote className="w-4 h-4 text-[#EFC415]" />
                  <span>Auszahlungen ({stats.payoutCount})</span>
                </button>

                <button
                  type="button"
                  disabled={isGeneratingBatchPdf || selectedReceiptEntries.length === 0}
                  onClick={handleGenerateBatchReceiptsPdf}
                  className="bg-[#9565C8] hover:bg-[#824EBB] disabled:opacity-40 text-white font-bold px-5 py-2.5 rounded-xl text-xs sm:text-sm shadow-lg flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                >
                  <FileCheck2 className="w-4 h-4 text-[#FEFCE8]" />
                  <span>
                    {isGeneratingBatchPdf
                      ? 'Erzeuge Sammel-PDF...'
                      : `Spendenbescheinigungen Sammel-PDF (${selectedReceiptEntries.length})`}
                  </span>
                </button>
              </div>
            </div>
        </div>
      )}

      {/* Modals */}
      <datalist id="szi-claim-basis-presets">
        {CLAIM_BASIS_PRESETS.map(preset => (
          <option key={preset} value={preset} />
        ))}
      </datalist>

      <DonationPasteModal
        isOpen={isPasteModalOpen}
        onClose={() => setIsPasteModalOpen(false)}
        initialText={pasteInitialText}
        onImportEntries={handleImportPasted}
      />

      <DonationSendModal
        isOpen={isSendModalOpen}
        onClose={() => {
          setIsSendModalOpen(false);
          setSendFocusEntryId(null);
        }}
        entries={entries}
        clubSettings={clubSettings}
        focusEntryId={sendFocusEntryId}
        onMarkAsSent={handleMarkAsSent}
      />

      {receiptEmailEntry && (
        <ReceiptEmailModal
          key={receiptEmailEntry.id}
          isOpen={true}
          onClose={() => setReceiptEmailEntryId(null)}
          entry={receiptEmailEntry}
          allEntries={entries}
          clubSettings={clubSettings}
          onPreviewSent={handlePreviewSent}
        />
      )}

      <PayoutExportModal
        isOpen={isPayoutModalOpen}
        onClose={() => setIsPayoutModalOpen(false)}
        entries={entries}
        clubSettings={clubSettings}
        transferSettings={transferSettings}
        onSaveTransferSettings={updated => {
          saveTransferExportSettings(updated);
          setTransferSettings(updated);
        }}
        onDownloadCsv={onDownloadCsv}
      />

      {/* Modal für verschlüsselten Team-/Backup-Export und Import */}
      {backupModalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#261420] text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Lock className="w-4 h-4 text-[#EFC415]" />
                <h3 className="text-sm font-bold">
                  {backupModalMode === 'export'
                    ? 'Arbeitsstand sichern (JSON / Verschlüsselt)'
                    : 'Verschlüsselten Arbeitsstand öffnen'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBackupModalMode(null);
                  setPendingEncryptedImport('');
                  setBackupPassword('');
                  setBackupModalError('');
                }}
                className="text-stone-300 hover:text-white p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              {backupModalMode === 'export' ? (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-amber-950 space-y-1">
                  <p className="font-bold">DSGVO-Hinweis (Art. 32 DSGVO):</p>
                  <p>
                    Der Arbeitsstand enthält personenbezogene Daten inkl. Anschriften, E-Mails und IBANs. Für den Team-Austausch bitte mit Passwort (AES-256-GCM) verschlüsseln und unverschlüsselte Dateien niemals per E-Mail oder Messenger teilen.
                  </p>
                </div>
              ) : (
                <p className="text-stone-600">
                  Diese Sicherungsdatei ist mit AES-256-GCM verschlüsselt. Bitte das beim Export gewählte Passwort eingeben:
                </p>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                  Passwort {backupModalMode === 'export' && '(mind. 8 Zeichen für Verschlüsselung)'}
                </label>
                <input
                  type="password"
                  value={backupPassword}
                  onChange={e => setBackupPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full text-xs p-2.5 border border-stone-300 rounded-xl bg-white"
                />
              </div>

              {backupModalError && (
                <p className="text-xs font-semibold text-rose-600">{backupModalError}</p>
              )}
            </div>

            <div className="px-5 py-3.5 bg-stone-50 border-t border-stone-200 flex flex-wrap justify-end gap-2">
              {backupModalMode === 'export' ? (
                <>
                  <button
                    type="button"
                    disabled={isProcessingBackup}
                    onClick={handleConfirmPlainExport}
                    className="px-3 py-2 rounded-xl border border-stone-300 hover:bg-stone-100 text-stone-700 text-xs font-semibold cursor-pointer"
                  >
                    Unverschlüsselt (nur lokal)
                  </button>
                  <button
                    type="button"
                    disabled={isProcessingBackup || backupPassword.length < 8}
                    onClick={handleConfirmEncryptedExport}
                    className="px-4 py-2 rounded-xl bg-[#9565C8] hover:bg-[#824EBB] disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Verschlüsselt speichern</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={isProcessingBackup || !backupPassword}
                  onClick={handleConfirmEncryptedImport}
                  className="px-4 py-2 rounded-xl bg-[#9565C8] hover:bg-[#824EBB] disabled:opacity-40 text-white text-xs font-bold cursor-pointer disabled:cursor-not-allowed"
                >
                  Entschlüsseln &amp; laden
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

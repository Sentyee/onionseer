import { ApiError } from '@/src/core/network/apiError';
import type { ExpiryCatalogLookup } from '@/src/features/inventory/domain/types';
import { confirmReceiptLocally, type ReceiptConfirmationTransaction } from '../domain/confirmation';
import { validateOcrText } from '../domain/ocr';
import { ReceiptError } from '../domain/errors';
import { buildConfirmPayload, buildUpdatePayload } from '../domain/receiptApi';
import type { ReceiptRepository } from '../domain/receiptRepository';
import { mapRemoteDetailToLocal, mapStoreDtoToLocal } from '../domain/receiptMapping';
import {
  applyDraftToReceipt,
  buildReceiptLinesFromDraft,
  type ReviewDraft,
} from '../domain/review';
import type { Receipt, ReceiptLine } from '../domain/types';
import type { ReceiptApi } from './receiptsApi';

export interface ReceiptServiceDeps {
  api: ReceiptApi;
  repository: ReceiptRepository;
  isOnline: () => Promise<boolean>;
  now: () => string;
  newId: () => string;
  onLocalChange?: (householdId: string) => void;
  /** Transacción local compartida con inventario (necesaria para confirmar). */
  confirmationTransaction?: ReceiptConfirmationTransaction;
  /** Catálogo cacheado para derivar el grupo de productos nuevos al confirmar. */
  catalog?: ExpiryCatalogLookup;
}

export interface SaveReviewResult {
  synced: boolean;
  receipt: Receipt;
  lines: ReceiptLine[];
  error: unknown;
}

export interface ConfirmReceiptResult {
  synced: boolean;
  receipt: Receipt;
  lines: ReceiptLine[];
  error: unknown;
}

interface SentConfirmationResult {
  receipt: Receipt;
  lines: ReceiptLine[];
  error: unknown;
}

function isTransientApiError(error: unknown): boolean {
  if (!(error instanceof ApiError)) {
    return false;
  }
  return (
    error.status === null ||
    error.status >= 500 ||
    error.code === 'session_expired' ||
    error.code === 'network' ||
    error.code === 'timeout' ||
    error.code === 'server'
  );
}

function errorReasonFrom(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'validation':
        return 'validation';
      case 'receipt_text_mismatch':
      case 'receipt_immutable':
      case 'not_found':
      case 'forbidden':
      case 'server':
      case 'timeout':
      case 'network':
        return error.code;
      default:
        return 'unknown';
    }
  }
  return 'unknown';
}

function isProtectedLocalReceipt(receipt: Receipt): boolean {
  return (
    receipt.localStatus === 'PENDING_PARSE' ||
    receipt.localStatus === 'CONFIRM_PENDING' ||
    receipt.localStatus === 'ERROR' ||
    receipt.localDirty ||
    receipt.serverStatus === null
  );
}

/**
 * Casos de uso offline-first de tickets. Lee y escribe siempre SQLite; la red
 * solo se usa para analizar texto pendiente, enviar borradores sucios y
 * refrescar la caché. Nunca pisa borradores/ediciones locales pendientes.
 */
export class ReceiptService {
  private readonly api: ReceiptApi;
  private readonly repository: ReceiptRepository;
  private readonly isOnline: () => Promise<boolean>;
  private readonly now: () => string;
  private readonly newId: () => string;
  private readonly onLocalChange?: (householdId: string) => void;
  private readonly confirmationTransaction?: ReceiptConfirmationTransaction;
  private readonly catalog?: ExpiryCatalogLookup;
  private readonly pendingSyncs = new Map<string, Promise<void>>();
  private readonly pendingConfirmations = new Map<string, Promise<SentConfirmationResult>>();

  constructor(deps: ReceiptServiceDeps) {
    this.api = deps.api;
    this.repository = deps.repository;
    this.isOnline = deps.isOnline;
    this.now = deps.now;
    this.newId = deps.newId;
    this.onLocalChange = deps.onLocalChange;
    this.confirmationTransaction = deps.confirmationTransaction;
    this.catalog = deps.catalog;
  }

  private announce(householdId: string): void {
    try {
      this.onLocalChange?.(householdId);
    } catch {
      // Un suscriptor roto no debe afectar a la escritura ya confirmada.
    }
  }

  /** Guarda un borrador local PENDING_PARSE a partir del texto OCR validado. */
  createLocalDraft(householdId: string, rawOcrText: string, id?: string): Receipt {
    const validation = validateOcrText(rawOcrText);
    if (validation.kind !== 'valid') {
      throw new ReceiptError('validation', 'receipts.validation.ocrTextInvalid');
    }
    const now = this.now();
    const receipt: Receipt = {
      id: id ?? this.newId(),
      householdId,
      storeId: null,
      storeName: null,
      purchasedAt: null,
      totalCents: null,
      rawOcrText: validation.text,
      localStatus: 'PENDING_PARSE',
      serverStatus: null,
      parserKey: null,
      errorReason: null,
      localDirty: false,
      pendingConfirmation: false,
      createdAt: now,
      updatedAt: now,
      confirmedAt: null,
    };
    this.repository.saveReceiptWithLines(receipt, []);
    this.announce(householdId);
    return receipt;
  }

  /**
   * Envía el texto OCR de un borrador PENDING_PARSE. Si no hay red o el fallo
   * es transitorio se queda pendiente para reintentar; si el servidor rechaza
   * los datos de forma permanente pasa a ERROR con motivo visible.
   */
  async processDraft(householdId: string, receiptId: string): Promise<Receipt> {
    const existing = this.repository.getReceipt(householdId, receiptId);
    if (!existing) {
      throw new ReceiptError('not_found');
    }
    if (existing.localStatus !== 'PENDING_PARSE') {
      return existing;
    }
    if (!(await this.isOnline())) {
      return existing;
    }
    try {
      const detail = await this.api.createReceipt(householdId, {
        id: existing.id,
        rawText: existing.rawOcrText,
      });
      const mapped = mapRemoteDetailToLocal(
        householdId,
        detail,
        existing,
        this.repository.listLines(existing.id),
      );
      this.repository.saveReceiptWithLines(mapped.receipt, mapped.lines);
      this.announce(householdId);
      return mapped.receipt;
    } catch (error) {
      if (isTransientApiError(error)) {
        return existing;
      }
      const failed: Receipt = {
        ...existing,
        localStatus: 'ERROR',
        errorReason: errorReasonFrom(error),
        updatedAt: this.now(),
      };
      this.repository.saveReceipt(failed);
      this.announce(householdId);
      return failed;
    }
  }

  /** Reintenta análisis pendientes y envío de borradores con cambios locales. */
  syncPending(householdId: string): Promise<void> {
    const existing = this.pendingSyncs.get(householdId);
    if (existing) {
      return existing;
    }
    const run = this.doSyncPending(householdId).finally(() => {
      this.pendingSyncs.delete(householdId);
    });
    this.pendingSyncs.set(householdId, run);
    return run;
  }

  private async doSyncPending(householdId: string): Promise<void> {
    if (!(await this.isOnline())) {
      return;
    }
    for (const receipt of this.repository.listReceipts(householdId)) {
      if (receipt.localStatus === 'PENDING_PARSE') {
        await this.processDraft(householdId, receipt.id);
      }
    }
    for (const receipt of this.repository.listReceipts(householdId)) {
      if (receipt.localStatus === 'PENDING_REVIEW' && receipt.localDirty) {
        await this.pushDirtyReview(householdId, receipt.id);
      }
    }
    for (const receipt of this.repository.listReceipts(householdId)) {
      if (receipt.localStatus === 'CONFIRM_PENDING') {
        await this.sendConfirmation(householdId, receipt.id);
      }
    }
  }

  private async pushDirtyReview(householdId: string, receiptId: string): Promise<void> {
    const existing = this.repository.getReceipt(householdId, receiptId);
    if (!existing || existing.localStatus !== 'PENDING_REVIEW' || !existing.localDirty) {
      return;
    }
    const lines = this.repository.listLines(receiptId);
    const payload = buildUpdatePayload(existing, lines);
    if (!payload) {
      return;
    }
    if (!(await this.isOnline())) {
      return;
    }
    try {
      const detail = await this.api.updateReceipt(householdId, receiptId, payload);
      const mapped = mapRemoteDetailToLocal(householdId, detail, existing, lines);
      this.repository.saveReceiptWithLines(mapped.receipt, mapped.lines);
      this.announce(householdId);
    } catch (error) {
      if (!isTransientApiError(error)) {
        // Un rechazo permanente del borrador (p. ej. confirmado en otro móvil)
        // se reflejará al refrescar; no pisamos la revisión local.
      }
    }
  }

  /**
   * Guarda la revisión local (transacción SQLite) y, si hay red y el borrador
   * cumple el contrato del backend, envía el PUT. Un fallo de red no pierde la
   * revisión: queda `localDirty` para reintentar.
   */
  async saveReviewDraft(
    householdId: string,
    receiptId: string,
    draft: ReviewDraft,
  ): Promise<SaveReviewResult> {
    const existing = this.repository.getReceipt(householdId, receiptId);
    if (!existing) {
      throw new ReceiptError('not_found');
    }
    if (existing.localStatus === 'CONFIRMED') {
      throw new ReceiptError('immutable');
    }
    if (existing.localStatus === 'PENDING_PARSE' || existing.localStatus === 'ERROR') {
      throw new ReceiptError('not_ready');
    }
    const now = this.now();
    const updatedReceipt = applyDraftToReceipt(existing, draft, now);
    const lines = buildReceiptLinesFromDraft(
      draft,
      receiptId,
      this.repository.listLines(receiptId),
      now,
    );
    this.repository.saveReceiptWithLines(updatedReceipt, lines);
    this.announce(householdId);

    const localResult: SaveReviewResult = {
      synced: false,
      receipt: updatedReceipt,
      lines,
      error: null,
    };
    if (!(await this.isOnline())) {
      return localResult;
    }
    const payload = buildUpdatePayload(updatedReceipt, lines);
    if (!payload) {
      return localResult;
    }
    try {
      const detail = await this.api.updateReceipt(householdId, receiptId, payload);
      const mapped = mapRemoteDetailToLocal(householdId, detail, updatedReceipt, lines);
      this.repository.saveReceiptWithLines(mapped.receipt, mapped.lines);
      this.announce(householdId);
      return {
        synced: true,
        receipt: mapped.receipt,
        lines: mapped.lines,
        error: null,
      };
    } catch (error) {
      return { ...localResult, error };
    }
  }

  /**
   * Confirma el ticket: primero ejecuta la transacción local (productos,
   * lotes, movimientos y ticket en CONFIRM_PENDING) y después, si hay red,
   * envía el POST de confirmación. Sin red queda encolado; un fallo transitorio
   * mantiene la cola y un rechazo permanente deja el motivo visible en ERROR.
   */
  async confirmReceipt(
    householdId: string,
    receiptId: string,
    draft: ReviewDraft,
  ): Promise<ConfirmReceiptResult> {
    if (!this.confirmationTransaction) {
      throw new Error('Falta la transacción local de confirmación de tickets');
    }
    const now = this.now();
    const local = this.confirmationTransaction.run(householdId, (stores) =>
      confirmReceiptLocally(householdId, receiptId, draft, stores, {
        now: () => now,
        newId: this.newId,
        catalog: this.catalog,
      }),
    );
    this.announce(householdId);

    if (local.receipt.localStatus !== 'CONFIRM_PENDING') {
      return {
        synced: local.receipt.localStatus === 'CONFIRMED',
        receipt: local.receipt,
        lines: local.lines,
        error: null,
      };
    }
    if (!(await this.isOnline())) {
      return {
        synced: false,
        receipt: local.receipt,
        lines: local.lines,
        error: null,
      };
    }
    const sent = await this.sendConfirmation(householdId, receiptId);
    return {
      synced: sent.receipt.localStatus === 'CONFIRMED',
      receipt: sent.receipt,
      lines: sent.lines,
      error: sent.error,
    };
  }

  /** Reintenta manualmente una confirmación pendiente (mismos UUID, sin duplicar lotes). */
  async retryConfirmation(householdId: string, receiptId: string): Promise<Receipt> {
    const result = await this.sendConfirmation(householdId, receiptId);
    return result.receipt;
  }

  private sendConfirmation(
    householdId: string,
    receiptId: string,
  ): Promise<SentConfirmationResult> {
    const key = `${householdId}:${receiptId}`;
    const inFlight = this.pendingConfirmations.get(key);
    if (inFlight) {
      return inFlight;
    }
    const run = this.doSendConfirmation(householdId, receiptId).finally(() => {
      this.pendingConfirmations.delete(key);
    });
    this.pendingConfirmations.set(key, run);
    return run;
  }

  private async doSendConfirmation(
    householdId: string,
    receiptId: string,
  ): Promise<SentConfirmationResult> {
    const existing = this.repository.getReceipt(householdId, receiptId);
    if (!existing) {
      throw new ReceiptError('not_found');
    }
    const lines = this.repository.listLines(receiptId);
    if (existing.localStatus !== 'CONFIRM_PENDING') {
      return { receipt: existing, lines, error: null };
    }
    if (!(await this.isOnline())) {
      return { receipt: existing, lines, error: null };
    }

    const payload = buildConfirmPayload(existing, lines);
    if (!payload) {
      const failed: Receipt = {
        ...existing,
        localStatus: 'ERROR',
        errorReason: 'validation',
        pendingConfirmation: false,
        updatedAt: this.now(),
      };
      this.repository.saveReceipt(failed);
      this.announce(householdId);
      return { receipt: failed, lines, error: new ReceiptError('validation') };
    }

    try {
      const detail = await this.api.confirmReceipt(householdId, receiptId, payload);
      const mapped = mapRemoteDetailToLocal(householdId, detail, existing, lines);
      this.repository.saveReceiptWithLines(mapped.receipt, mapped.lines);
      this.announce(householdId);
      return { receipt: mapped.receipt, lines: mapped.lines, error: null };
    } catch (error) {
      if (isTransientApiError(error)) {
        return { receipt: existing, lines, error };
      }
      const failed: Receipt = {
        ...existing,
        localStatus: 'ERROR',
        serverStatus: existing.serverStatus ?? 'PENDING_REVIEW',
        errorReason: errorReasonFrom(error),
        localDirty: false,
        pendingConfirmation: false,
        updatedAt: this.now(),
      };
      this.repository.saveReceipt(failed);
      this.announce(householdId);
      return { receipt: failed, lines, error };
    }
  }

  async refreshStores(householdId: string): Promise<void> {
    if (!(await this.isOnline())) {
      return;
    }
    const remote = await this.api.listStores(householdId);
    this.repository.replaceStores(
      householdId,
      remote.map((store) => mapStoreDtoToLocal(store, householdId)),
    );
    this.announce(householdId);
  }

  /**
   * Refresca tiendas y tickets desde la API. No toca borradores locales
   * pendientes (PENDING_PARSE, ERROR, ediciones sucias, confirmación pendiente)
   * ni elimina filas que solo existen en local.
   */
  async refreshCache(householdId: string): Promise<void> {
    if (!(await this.isOnline())) {
      return;
    }
    await this.refreshStores(householdId);

    const summaries = [];
    let page = 0;
    let totalPages = 1;
    while (page < totalPages && page < 100) {
      const response = await this.api.listReceipts(householdId, { page, size: 100 });
      summaries.push(...response.content);
      totalPages = response.totalPages;
      page += 1;
    }

    const remoteIds = new Set(summaries.map((summary) => summary.id));
    let changed = false;
    for (const summary of summaries) {
      const local = this.repository.getReceipt(householdId, summary.id);
      if (local && isProtectedLocalReceipt(local)) {
        continue;
      }
      if (
        local &&
        !local.localDirty &&
        local.serverStatus === summary.status &&
        local.updatedAt === summary.updatedAt &&
        local.storeId === summary.storeId &&
        local.storeName === summary.storeName
      ) {
        continue;
      }
      const detail = await this.api.getReceipt(householdId, summary.id);
      const existingLines = this.repository.listLines(summary.id);
      const mapped = mapRemoteDetailToLocal(householdId, detail, local, existingLines);
      this.repository.saveReceiptWithLines(mapped.receipt, mapped.lines);
      changed = true;
    }

    for (const local of this.repository.listReceipts(householdId)) {
      if (remoteIds.has(local.id) || isProtectedLocalReceipt(local)) {
        continue;
      }
      this.repository.deleteReceipt(householdId, local.id);
      changed = true;
    }
    if (changed) {
      this.announce(householdId);
    }
  }

  /**
   * Borra un ticket. Los borradores que nunca llegaron al servidor se borran
   * siempre en local; los que ya conoce el servidor exigen conexión para
   * borrarlos también allí (y así eliminar observaciones si estuviera confirmado).
   */
  async deleteReceipt(householdId: string, receiptId: string): Promise<void> {
    const existing = this.repository.getReceipt(householdId, receiptId);
    if (!existing) {
      return;
    }
    const localOnly =
      existing.serverStatus === null &&
      (existing.localStatus === 'PENDING_PARSE' || existing.localStatus === 'ERROR');
    if (localOnly) {
      this.repository.deleteReceipt(householdId, receiptId);
      this.announce(householdId);
      return;
    }
    if (!(await this.isOnline())) {
      throw new ReceiptError('delete_offline');
    }
    try {
      await this.api.deleteReceipt(householdId, receiptId);
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) {
        throw error;
      }
    }
    this.repository.deleteReceipt(householdId, receiptId);
    this.announce(householdId);
  }
}

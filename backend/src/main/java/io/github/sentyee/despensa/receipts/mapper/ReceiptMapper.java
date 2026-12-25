package io.github.sentyee.despensa.receipts.mapper;

import io.github.sentyee.despensa.receipts.api.ReceiptDetailResponse;
import io.github.sentyee.despensa.receipts.api.ReceiptLineResponse;
import io.github.sentyee.despensa.receipts.api.ReceiptSummaryResponse;
import io.github.sentyee.despensa.receipts.api.StoreResponse;
import io.github.sentyee.despensa.receipts.domain.Receipt;
import io.github.sentyee.despensa.receipts.domain.ReceiptLine;
import io.github.sentyee.despensa.receipts.domain.Store;
import java.util.List;
import org.mapstruct.Mapper;

/** Traduce entidades de receipts a DTO de su API (MapStruct para los mapeos directos). */
@Mapper(componentModel = "spring")
public interface ReceiptMapper {

  StoreResponse toStoreResponse(Store store);

  ReceiptLineResponse toLineResponse(ReceiptLine line);

  default ReceiptSummaryResponse toSummary(Receipt receipt, String storeName) {
    return new ReceiptSummaryResponse(
        receipt.getId(),
        receipt.getStoreId(),
        storeName,
        receipt.getPurchasedAt(),
        receipt.getTotal(),
        receipt.getStatus(),
        receipt.getParserKey(),
        receipt.getCreatedAt(),
        receipt.getUpdatedAt(),
        receipt.getConfirmedAt());
  }

  default ReceiptDetailResponse toDetail(
      Receipt receipt, String storeName, List<ReceiptLine> lines) {
    List<ReceiptLineResponse> lineResponses = lines.stream().map(this::toLineResponse).toList();
    return new ReceiptDetailResponse(
        receipt.getId(),
        receipt.getStoreId(),
        storeName,
        receipt.getPurchasedAt(),
        receipt.getTotal(),
        receipt.getRawOcrText(),
        receipt.getStatus(),
        receipt.getParserKey(),
        receipt.getUploadedBy(),
        receipt.getConfirmedBy(),
        receipt.getCreatedAt(),
        receipt.getUpdatedAt(),
        receipt.getConfirmedAt(),
        lineResponses);
  }
}

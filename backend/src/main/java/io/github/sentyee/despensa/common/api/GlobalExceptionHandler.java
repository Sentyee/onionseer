package io.github.sentyee.despensa.common.api;

import io.github.sentyee.despensa.common.domain.AlreadyMemberException;
import io.github.sentyee.despensa.common.domain.BarcodeNotFoundException;
import io.github.sentyee.despensa.common.domain.BarcodeProviderUnavailableException;
import io.github.sentyee.despensa.common.domain.DuplicateEmailException;
import io.github.sentyee.despensa.common.domain.ForbiddenOperationException;
import io.github.sentyee.despensa.common.domain.InsufficientQuantityException;
import io.github.sentyee.despensa.common.domain.InvalidBarcodeException;
import io.github.sentyee.despensa.common.domain.InvalidCatalogQueryException;
import io.github.sentyee.despensa.common.domain.InvalidCredentialsException;
import io.github.sentyee.despensa.common.domain.InvalidInventoryDataException;
import io.github.sentyee.despensa.common.domain.InvalidInvitationException;
import io.github.sentyee.despensa.common.domain.InvalidNutritionPeriodException;
import io.github.sentyee.despensa.common.domain.InvalidPasswordResetException;
import io.github.sentyee.despensa.common.domain.InvalidPriceMonthException;
import io.github.sentyee.despensa.common.domain.InvalidPriceRangeException;
import io.github.sentyee.despensa.common.domain.InvalidReceiptDataException;
import io.github.sentyee.despensa.common.domain.InvalidRefreshTokenException;
import io.github.sentyee.despensa.common.domain.InvalidShoppingDataException;
import io.github.sentyee.despensa.common.domain.InvalidStateTransitionException;
import io.github.sentyee.despensa.common.domain.InvalidStatsRangeException;
import io.github.sentyee.despensa.common.domain.InvalidSyncCursorException;
import io.github.sentyee.despensa.common.domain.InvalidTimezoneException;
import io.github.sentyee.despensa.common.domain.LastAdminException;
import io.github.sentyee.despensa.common.domain.ProductHasActiveItemsException;
import io.github.sentyee.despensa.common.domain.ReceiptImmutableException;
import io.github.sentyee.despensa.common.domain.ReceiptTextMismatchException;
import io.github.sentyee.despensa.common.domain.ResourceNotFoundException;
import io.github.sentyee.despensa.common.domain.ShoppingItemDuplicateException;
import io.github.sentyee.despensa.common.domain.ShoppingItemImmutableException;
import java.util.List;
import java.util.Locale;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.MessageSource;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.NoHandlerFoundException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/** Convierte las excepciones de la app en ProblemDetail (RFC 7807), respetando Accept-Language. */
@RestControllerAdvice
public class GlobalExceptionHandler {

  private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

  private final MessageSource messageSource;

  public GlobalExceptionHandler(MessageSource messageSource) {
    this.messageSource = messageSource;
  }

  @ExceptionHandler(MethodArgumentNotValidException.class)
  ProblemDetail handleValidation(MethodArgumentNotValidException ex, Locale locale) {
    ProblemDetail problem = problem(HttpStatus.BAD_REQUEST, "error.validation", locale);
    List<ValidationError> errors =
        ex.getBindingResult().getFieldErrors().stream()
            .map(error -> new ValidationError(error.getField(), error.getDefaultMessage()))
            .toList();
    problem.setProperty("errors", errors);
    return problem;
  }

  @ExceptionHandler(DuplicateEmailException.class)
  ProblemDetail handleDuplicateEmail(Locale locale) {
    return problem(HttpStatus.CONFLICT, "error.duplicate.email", locale);
  }

  @ExceptionHandler({InvalidCredentialsException.class, InvalidRefreshTokenException.class})
  ProblemDetail handleUnauthorized(Exception ex, Locale locale) {
    String code =
        ex instanceof InvalidRefreshTokenException
            ? "error.invalid.refresh.token"
            : "error.invalid.credentials";
    return problem(HttpStatus.UNAUTHORIZED, code, locale);
  }

  @ExceptionHandler(InvalidPasswordResetException.class)
  ProblemDetail handleInvalidPasswordReset(Locale locale) {
    return problem(HttpStatus.BAD_REQUEST, "error.invalid.password.reset", locale);
  }

  @ExceptionHandler(ForbiddenOperationException.class)
  ProblemDetail handleForbidden(Locale locale) {
    return problem(HttpStatus.FORBIDDEN, "error.forbidden", locale);
  }

  @ExceptionHandler({LastAdminException.class, AlreadyMemberException.class})
  ProblemDetail handleConflict(Exception ex, Locale locale) {
    String code =
        ex instanceof AlreadyMemberException ? "error.already.member" : "error.last.admin";
    return problem(HttpStatus.CONFLICT, code, locale);
  }

  @ExceptionHandler({InvalidInvitationException.class, InvalidTimezoneException.class})
  ProblemDetail handleBadRequest(Exception ex, Locale locale) {
    String code =
        ex instanceof InvalidInvitationException
            ? "error.invalid.invitation"
            : "error.invalid.timezone";
    return problem(HttpStatus.BAD_REQUEST, code, locale);
  }

  @ExceptionHandler(InvalidCatalogQueryException.class)
  ProblemDetail handleInvalidCatalogQuery(Locale locale) {
    return problem(HttpStatus.BAD_REQUEST, "error.invalid.catalog.query", locale);
  }

  @ExceptionHandler(InvalidNutritionPeriodException.class)
  ProblemDetail handleInvalidNutritionPeriod(Locale locale) {
    return problem(HttpStatus.BAD_REQUEST, "error.invalid.nutrition.period", locale);
  }

  @ExceptionHandler(InvalidPriceRangeException.class)
  ProblemDetail handleInvalidPriceRange(Locale locale) {
    return problem(HttpStatus.BAD_REQUEST, "error.invalid.price.range", locale);
  }

  @ExceptionHandler(InvalidPriceMonthException.class)
  ProblemDetail handleInvalidPriceMonth(Locale locale) {
    return problem(HttpStatus.BAD_REQUEST, "error.invalid.price.month", locale);
  }

  @ExceptionHandler(InvalidStatsRangeException.class)
  ProblemDetail handleInvalidStatsRange(Locale locale) {
    return problem(HttpStatus.BAD_REQUEST, "error.invalid.stats.range", locale);
  }

  @ExceptionHandler(InvalidBarcodeException.class)
  ProblemDetail handleInvalidBarcode(Locale locale) {
    return problem(HttpStatus.BAD_REQUEST, "error.invalid.barcode", locale);
  }

  @ExceptionHandler(BarcodeNotFoundException.class)
  ProblemDetail handleBarcodeNotFound(Locale locale) {
    return problem(HttpStatus.NOT_FOUND, "error.barcode.not.found", locale);
  }

  @ExceptionHandler(BarcodeProviderUnavailableException.class)
  ProblemDetail handleBarcodeProviderUnavailable(Locale locale) {
    return problem(HttpStatus.SERVICE_UNAVAILABLE, "error.barcode.provider.unavailable", locale);
  }

  @ExceptionHandler(InvalidInventoryDataException.class)
  ProblemDetail handleInvalidInventoryData(Locale locale) {
    return problem(HttpStatus.BAD_REQUEST, "error.invalid.inventory.data", locale);
  }

  @ExceptionHandler(InvalidShoppingDataException.class)
  ProblemDetail handleInvalidShoppingData(Locale locale) {
    return problem(HttpStatus.BAD_REQUEST, "error.invalid.shopping.data", locale);
  }

  @ExceptionHandler(InvalidReceiptDataException.class)
  ProblemDetail handleInvalidReceiptData(InvalidReceiptDataException ex, Locale locale) {
    ProblemDetail problem = problem(HttpStatus.BAD_REQUEST, "error.invalid.receipt.data", locale);
    if (ex.getField() != null) {
      problem.setProperty(
          "errors", List.of(new ValidationError(ex.getField(), problem.getDetail())));
    }
    return problem;
  }

  @ExceptionHandler(ReceiptImmutableException.class)
  ProblemDetail handleReceiptImmutable(Locale locale) {
    return problem(HttpStatus.CONFLICT, "error.receipt.immutable", locale);
  }

  @ExceptionHandler(ReceiptTextMismatchException.class)
  ProblemDetail handleReceiptTextMismatch(Locale locale) {
    return problem(HttpStatus.CONFLICT, "error.receipt.text.mismatch", locale);
  }

  @ExceptionHandler(ShoppingItemDuplicateException.class)
  ProblemDetail handleShoppingItemDuplicate(Locale locale) {
    return problem(HttpStatus.CONFLICT, "error.shopping.item.duplicate", locale);
  }

  @ExceptionHandler(ShoppingItemImmutableException.class)
  ProblemDetail handleShoppingItemImmutable(Locale locale) {
    return problem(HttpStatus.CONFLICT, "error.shopping.item.immutable", locale);
  }

  @ExceptionHandler(InvalidSyncCursorException.class)
  ProblemDetail handleInvalidSyncCursor(Locale locale) {
    return problem(HttpStatus.BAD_REQUEST, "error.invalid.sync.cursor", locale);
  }

  @ExceptionHandler({
    InvalidStateTransitionException.class,
    InsufficientQuantityException.class,
    ProductHasActiveItemsException.class
  })
  ProblemDetail handleInventoryConflict(Exception ex, Locale locale) {
    String code;
    if (ex instanceof InsufficientQuantityException) {
      code = "error.insufficient.quantity";
    } else if (ex instanceof ProductHasActiveItemsException) {
      code = "error.product.has.active.items";
    } else {
      code = "error.invalid.state.transition";
    }
    return problem(HttpStatus.CONFLICT, code, locale);
  }

  @ExceptionHandler(HttpMessageNotReadableException.class)
  ProblemDetail handleUnreadableBody(Locale locale) {
    return problem(HttpStatus.BAD_REQUEST, "error.malformed.request", locale);
  }

  @ExceptionHandler(ResourceNotFoundException.class)
  ProblemDetail handleNotFound(Locale locale) {
    return problem(HttpStatus.NOT_FOUND, "error.not.found", locale);
  }

  @ExceptionHandler({NoResourceFoundException.class, NoHandlerFoundException.class})
  ProblemDetail handleNoRoute(Locale locale) {
    return problem(HttpStatus.NOT_FOUND, "error.not.found", locale);
  }

  @ExceptionHandler(Exception.class)
  ProblemDetail handleUnexpected(Exception ex, Locale locale) {
    log.error("Error no esperado al atender la petición", ex);
    return problem(HttpStatus.INTERNAL_SERVER_ERROR, "error.internal", locale);
  }

  private ProblemDetail problem(HttpStatus status, String code, Locale locale) {
    ProblemDetail detail = ProblemDetail.forStatus(status);
    detail.setTitle(status.getReasonPhrase());
    detail.setDetail(messageSource.getMessage(code, null, code, locale));
    detail.setProperty("code", code);
    return detail;
  }

  /** Un campo inválido, tal como lo expone la lista "errors" del ProblemDetail. */
  public record ValidationError(String field, String message) {}
}

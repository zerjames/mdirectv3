package com.muamalat.mdirect.repository;

import com.muamalat.mdirect.exception.BusinessException;
import java.sql.SQLException;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;

public final class PgErrors {
  private PgErrors() {}

  public static RuntimeException translate(DataAccessException e) {
    Throwable cur = e;
    while (cur != null) {
      if (cur instanceof SQLException sqlEx) {
        String state = sqlEx.getSQLState();
        if (state != null) {
          String msg = cleanPgMessage(sqlEx.getMessage());
          return switch (state) {
            case "P0400" -> BusinessException.badRequest(msg);
            case "P0403" -> BusinessException.forbidden();
            case "P0404" -> BusinessException.notFound(msg);
            case "P0409" -> BusinessException.conflict(msg);
            case "P0500" -> new BusinessException(HttpStatus.INTERNAL_SERVER_ERROR, msg);
            default -> e;
          };
        }
      }
      cur = cur.getCause();
    }
    return e;
  }

  private static String cleanPgMessage(String raw) {
    if (raw == null || raw.isBlank()) return "Permintaan tidak dapat diproses.";
    String cleaned = raw.replaceFirst("^ERROR:\\s*", "");
    int whereIdx = cleaned.indexOf("\n  Where:");
    if (whereIdx < 0) whereIdx = cleaned.indexOf("\r\n  Where:");
    if (whereIdx > 0) cleaned = cleaned.substring(0, whereIdx);
    return cleaned.trim();
  }
}

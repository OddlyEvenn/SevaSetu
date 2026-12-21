/**
 * Structured security event logger.
 * Never log credentials, tokens, OTPs, or raw secrets.
 */

export type SecuritySeverity = "INFO" | "WARN" | "HIGH" | "CRITICAL";

export interface SecurityEvent {
  event: string;
  severity: SecuritySeverity;
  actorId?: string | null;
  ip?: string;
  path?: string;
  details?: Record<string, unknown>;
}

export function logSecurityEvent(evt: SecurityEvent): void {
  const record = {
    timestamp: new Date().toISOString(),
    type: "SECURITY_EVENT",
    ...evt,
  };

  if (evt.severity === "CRITICAL" || evt.severity === "HIGH") {
    console.error(JSON.stringify(record));
  } else if (evt.severity === "WARN") {
    console.warn(JSON.stringify(record));
  } else {
    console.info(JSON.stringify(record));
  }
}

import {
  classifyCooperativeMutation,
  sanitizeAuditPayload,
} from '../cooperative-audit.service';

describe('CooperativeAuditService — Classifier & Redaction Unit Tests', () => {
  it('mengklasifikasikan modul dan aksi mutasi koperasi secara akurat', () => {
    const loanApprove = classifyCooperativeMutation(
      'POST',
      '/api/cooperative/loans/123e4567-e89b-12d3-a456-426614174000/approve'
    );
    expect(loanApprove.entity).toBe('COOP_LOANS');
    expect(loanApprove.action).toBe('APPROVE');
    expect(loanApprove.entityId).toBe('123e4567-e89b-12d3-a456-426614174000');

    const deposit = classifyCooperativeMutation('POST', '/api/cooperative/savings/deposit');
    expect(deposit.entity).toBe('COOP_SAVINGS');
    expect(deposit.action).toBe('DEPOSIT');

    const delegation = classifyCooperativeMutation('PUT', '/api/cooperative/settings/delegation');
    expect(delegation.entity).toBe('COOP_DELEGATION');
    expect(delegation.action).toBe('DELEGATION_UPDATE');
  });

  it('menyensor field sensitif (password, pin, token) dan memotong string terlalu panjang', () => {
    const sanitized = sanitizeAuditPayload({
      nominal: 500000,
      pin: '123456',
      password: 'secret',
      catatan: 'A'.repeat(400),
    }) as any;

    expect(sanitized.nominal).toBe(500000);
    expect(sanitized.pin).toBe('[REDACTED]');
    expect(sanitized.password).toBe('[REDACTED]');
    expect(String(sanitized.catatan)).toContain('[truncated 400 chars]');
  });
});

import { describe, expect, it } from 'vitest';
import { mapRoleSlugToWorkflowRole } from '@/services/auth';

describe('existing Keycloak worker role routing', () => {
  it.each([
    ['scruitiny', 'ROLE_HEC_SCRUTINY'],
    ['attestation', 'ROLE_HEC_ATTESTATION'],
    ['controller_l1', 'ROLE_CONTROLLER_L1'],
    ['University Controller L2', 'ROLE_CONTROLLER_L2'],
  ])('routes %s to its operational workspace', (role, expected) => {
    expect(mapRoleSlugToWorkflowRole([role]).roleType).toBe(expected);
  });
  it('does not turn an unknown role into manager access', () => {
    expect(() => mapRoleSlugToWorkflowRole(['unrelated-role'])).toThrow(
      'No authorized worker workspace'
    );
  });
});

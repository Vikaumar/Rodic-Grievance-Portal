import { canAccessGrievance, toClientGrievance, visibleAuditFilter, type AuthenticatedUser } from './security.js';

const contractor: AuthenticatedUser = {
  id: 'contractor-1',
  name: 'Contractor',
  email: 'contractor@example.test',
  role: 'contractor',
  companyId: 'company-a',
  packageIds: ['PKG-01']
};
const officer: AuthenticatedUser = {
  id: 'officer-1',
  name: 'Officer',
  email: 'officer@example.test',
  role: 'officer_l1',
  packageIds: ['PKG-01']
};

describe('grievance privacy boundaries', () => {
  test('contractor response omits internal notes and routing internals', () => {
    const response = toClientGrievance({
      companyId: 'company-a',
      currentOfficerId: 'officer-1',
      routingSnapshot: { level1OfficerId: 'officer-1' },
      internalNotes: [{ text: 'Internal only', attachments: [{ filename: 'private.pdf' }] }],
      publicMessages: [{ text: 'Please send the bill copy.' }],
      subject: 'Payment delay'
    }, contractor);

    expect(response).not.toHaveProperty('internalNotes');
    expect(response).not.toHaveProperty('companyId');
    expect(response).not.toHaveProperty('currentOfficerId');
    expect(response).not.toHaveProperty('routingSnapshot');
    expect(response).toHaveProperty('publicMessages.0.text', 'Please send the bill copy.');
  });

  test('contractor audit history filter excludes private notes and routing identifiers', () => {
    expect(visibleAuditFilter(contractor)).toEqual({
      action: { $ne: 'internal_note_added' },
      field: { $nin: ['internalNotes', 'currentOfficerId', 'routingSnapshot', 'companyId'] }
    });
    expect(visibleAuditFilter(officer)).toEqual({});
  });

  test('only the owning contractor or currently assigned officer can open a grievance', () => {
    expect(canAccessGrievance(contractor, 'company-a', 'officer-1')).toBe(true);
    expect(canAccessGrievance(contractor, 'company-b', 'officer-1')).toBe(false);
    expect(canAccessGrievance(officer, 'company-a', 'officer-1')).toBe(true);
    expect(canAccessGrievance(officer, 'company-a', 'officer-2')).toBe(false);
  });
});

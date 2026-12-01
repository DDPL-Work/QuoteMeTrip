/**
 * Phase A Security Remediation Automated Tests (Offline / Mocked).
 *
 * Covers:
 * - F-01: Quote request lookup access controls, sequential ID blocking, PII minimization
 * - F-03: Access-controlled /uploads handler (traversal, private docs, public assets)
 */
import assert from 'node:assert';
import { describe, it, before, after } from 'node:test';
import http from 'node:http';
import express from 'express';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { QuoteRequestService } from '../../src/modules/quote-requests/quote-request.service.js';
import { createUploadAccessHandler } from '../../src/middleware/uploadAccess.js';
import { signAccessToken } from '../../src/utils/jwt.js';

describe('Phase A Security Remediation — F-01 & F-03', () => {
  describe('F-01: QuoteRequestService.getAuthorizedQuoteRequest', () => {
    const service = new QuoteRequestService();
    const mockRecord = {
      id: 42,
      referenceNo: 'QMT-20261127-ABCD',
      travellerId: 100,
      contactName: 'Alice Traveller',
      contactEmail: 'alice@example.com',
      contactPhone: '+905551112233',
      traveller: { id: 100, name: 'Alice Traveller', email: 'alice@example.com' },
      assignments: [
        {
          id: 1,
          partnerId: 10,
          status: 'sent',
          partner: {
            id: 10,
            agencyName: 'Aegean Tours',
            contactPerson: 'Bob Partner',
            phone: '+905559990001',
            businessEmail: 'bob@aegean.example.com',
            city: 'Bodrum',
            country: 'Turkey',
            status: 'approved',
          },
        },
        {
          id: 2,
          partnerId: 20,
          status: 'sent',
          partner: {
            id: 20,
            agencyName: 'Rival Tours',
            contactPerson: 'Eve Rival',
            phone: '+905559990002',
            businessEmail: 'eve@rival.example.com',
            city: 'Antalya',
            country: 'Turkey',
            status: 'approved',
          },
        },
      ],
      quoteRequestQuotations: [
        { id: 501, agencyId: 10, status: 'submitted', agency: { id: 10, agencyName: 'Aegean Tours', phone: '+905559990001' } },
        { id: 502, agencyId: 20, status: 'draft', agency: { id: 20, agencyName: 'Rival Tours', phone: '+905559990002' } },
      ],
    };

    service.getQuoteRequest = async () => ({ ...mockRecord });

    const findAgencyProfileByUserId = async (userId) => {
      if (userId === 200) return { id: 10 }; // Assigned agency
      if (userId === 300) return { id: 99 }; // Unrelated agency
      return null;
    };

    it('rejects unauthenticated access with 401', async () => {
      await assert.rejects(
        () => service.getAuthorizedQuoteRequest('QMT-20261127-ABCD', null, { findAgencyProfileByUserId }),
        (err) => err.statusCode === 401,
      );
    });

    it('blocks sequential numeric IDs for non-admin users with 403', async () => {
      await assert.rejects(
        () => service.getAuthorizedQuoteRequest('42', { id: 100, role: 'traveller' }, { findAgencyProfileByUserId }),
        (err) => err.statusCode === 403 && /Sequential numeric IDs/.test(err.message),
      );
      await assert.rejects(
        () => service.getAuthorizedQuoteRequest('42', { id: 200, role: 'agency' }, { findAgencyProfileByUserId }),
        (err) => err.statusCode === 403,
      );
    });

    it('rejects cross-traveller access with 403', async () => {
      await assert.rejects(
        () => service.getAuthorizedQuoteRequest('QMT-20261127-ABCD', { id: 999, role: 'traveller' }, { findAgencyProfileByUserId }),
        (err) => err.statusCode === 403,
      );
    });

    it('allows owning traveller and strips partner PII & draft quotations', async () => {
      const res = await service.getAuthorizedQuoteRequest('QMT-20261127-ABCD', { id: 100, role: 'traveller' }, { findAgencyProfileByUserId });
      assert.strictEqual(res.referenceNo, 'QMT-20261127-ABCD');
      assert.strictEqual(res.assignments[0].partner.agencyName, 'Aegean Tours');
      assert.strictEqual(res.assignments[0].partner.phone, undefined);
      assert.strictEqual(res.assignments[0].partner.businessEmail, undefined);
      assert.strictEqual(res.quoteRequestQuotations.length, 1);
      assert.strictEqual(res.quoteRequestQuotations[0].id, 501);
    });

    it('rejects unrelated agency with 403', async () => {
      await assert.rejects(
        () => service.getAuthorizedQuoteRequest('QMT-20261127-ABCD', { id: 300, role: 'agency' }, { findAgencyProfileByUserId }),
        (err) => err.statusCode === 403,
      );
    });

    it('allows assigned agency scoped strictly to own assignment/quotations without traveller contact PII', async () => {
      const res = await service.getAuthorizedQuoteRequest('QMT-20261127-ABCD', { id: 200, role: 'agency' }, { findAgencyProfileByUserId });
      assert.strictEqual(res.assignments.length, 1);
      assert.strictEqual(res.assignments[0].partnerId, 10);
      assert.strictEqual(res.quoteRequestQuotations.length, 1);
      assert.strictEqual(res.quoteRequestQuotations[0].agencyId, 10);
      assert.strictEqual(res.contactEmail, undefined);
      assert.strictEqual(res.contactPhone, undefined);
    });

    it('allows admin full access by reference or numeric ID', async () => {
      const res = await service.getAuthorizedQuoteRequest('42', { id: 1, role: 'admin' }, { findAgencyProfileByUserId });
      assert.strictEqual(res.id, 42);
      assert.strictEqual(res.assignments.length, 2);
      assert.strictEqual(res.contactEmail, 'alice@example.com');
    });
  });

  describe('F-03: Access-controlled /uploads middleware', () => {
    let tempUploads;
    let server;
    let baseUrl;
    let adminToken;
    let ownerAgencyToken;
    let otherAgencyToken;
    let travellerToken;

    before(async () => {
      process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test_jwt_access_secret_32_characters_long_min!';
      tempUploads = mkdtempSync(join(tmpdir(), 'qmt-uploads-test-'));
      writeFileSync(join(tempUploads, 'public_avatar.png'), 'PNG_PUBLIC_DATA');
      writeFileSync(join(tempUploads, 'private_license.png'), 'PNG_PRIVATE_LICENSE');
      writeFileSync(join(tempUploads, '.gitkeep'), '');

      adminToken = signAccessToken({ id: 1, role: 'admin' });
      ownerAgencyToken = signAccessToken({ id: 200, role: 'agency' });
      otherAgencyToken = signAccessToken({ id: 300, role: 'agency' });
      travellerToken = signAccessToken({ id: 100, role: 'traveller' });

      const app = express();
      app.use(
        '/uploads',
        createUploadAccessHandler({
          uploadsDir: tempUploads,
          findPrivateDocument: async (relPath) => {
            if (relPath === '/uploads/private_license.png') {
              return { id: 1, ownerUserId: 200 };
            }
            return null;
          },
        }),
      );

      await new Promise((resolve) => {
        server = http.createServer(app);
        server.listen(0, '127.0.0.1', () => {
          baseUrl = `http://127.0.0.1:${server.address().port}`;
          resolve();
        });
      });
    });

    after(async () => {
      if (server) await new Promise((resolve) => server.close(resolve));
      try {
        rmSync(tempUploads, { recursive: true, force: true });
      } catch {
        // ignore
      }
    });

    it('allows public media assets with nosniff header', async () => {
      const res = await fetch(`${baseUrl}/uploads/public_avatar.png`);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.headers.get('x-content-type-options'), 'nosniff');
      assert.strictEqual(await res.text(), 'PNG_PUBLIC_DATA');
    });

    it('blocks dotfiles and path traversal attempts with 403', async () => {
      const dotRes = await fetch(`${baseUrl}/uploads/.gitkeep`);
      assert.strictEqual(dotRes.status, 403);

      const travRes = await fetch(`${baseUrl}/uploads/..%2fpackage.json`);
      assert.strictEqual(travRes.status, 403);
    });

    it('rejects unauthenticated access to private agency documents with 401', async () => {
      const res = await fetch(`${baseUrl}/uploads/private_license.png`);
      assert.strictEqual(res.status, 401);
    });

    it('rejects rival agency and traveller access to private agency documents with 403', async () => {
      const rivalRes = await fetch(`${baseUrl}/uploads/private_license.png`, {
        headers: { Authorization: `Bearer ${otherAgencyToken}` },
      });
      assert.strictEqual(rivalRes.status, 403);

      const travRes = await fetch(`${baseUrl}/uploads/private_license.png`, {
        headers: { Authorization: `Bearer ${travellerToken}` },
      });
      assert.strictEqual(travRes.status, 403);
    });

    it('allows owning agency and admin to retrieve private agency documents', async () => {
      const ownerRes = await fetch(`${baseUrl}/uploads/private_license.png`, {
        headers: { Authorization: `Bearer ${ownerAgencyToken}` },
      });
      assert.strictEqual(ownerRes.status, 200);
      assert.strictEqual(await ownerRes.text(), 'PNG_PRIVATE_LICENSE');

      const adminRes = await fetch(`${baseUrl}/uploads/private_license.png`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.strictEqual(adminRes.status, 200);
    });
  });
});

import { describe, expect, it, vi } from 'vitest';
import QRCode from 'qrcode';
import { parseVietnameseCitizenIdQr } from '@idswyft/shared';

vi.mock('../storage.js', () => ({
  StorageService: class {},
}));

import { BarcodeService } from '../barcode.js';

describe('parseVietnameseCitizenIdQr', () => {
  it.each([
    ['older card QR on the front', '012345678901|012345678|NGUYEN VAN A|02012000|Nam|HA NOI|HA NOI|01012021'],
    ['newer card QR on the back', '012345678901||NGUYEN VAN A|02012000|Nữ|HA NOI|HA NOI|01012021'],
  ])('parses a Vietnamese citizen-ID payload (%s)', (_label, rawValue) => {
    expect(parseVietnameseCitizenIdQr(rawValue)).toEqual({
      full_name: 'NGUYEN VAN A',
      id_number: '012345678901',
      date_of_birth: '2000-01-02',
    });
  });

  it.each([
    '01234567890|012345678|NGUYEN VAN A|02012000|Nam|HA NOI',
    '012345678901|012345678|NGUYEN VAN A|31022000|Nam|HA NOI',
    '012345678901|012345678|NGUYEN VAN A|02012000|Unknown|HA NOI',
  ])('rejects malformed or unsupported QR payloads', rawValue => {
    expect(parseVietnameseCitizenIdQr(rawValue)).toBeNull();
  });

  it('decodes a Vietnamese citizen-ID QR image without exposing the raw payload', async () => {
    const rawValue = '012345678901||NGUYEN VAN A|02012000|Nam|HA NOI|HA NOI|01012021';
    const imageBuffer = await QRCode.toBuffer(rawValue, { margin: 4, width: 800 });
    const barcodeService = new BarcodeService();

    await expect(barcodeService.scanVietnameseCitizenIdQrFromBuffer(imageBuffer)).resolves.toEqual({
      full_name: 'NGUYEN VAN A',
      id_number: '012345678901',
      date_of_birth: '2000-01-02',
    });
  });
});

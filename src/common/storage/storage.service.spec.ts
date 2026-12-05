import { Readable } from 'node:stream';
import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  type S3Client,
} from '@aws-sdk/client-s3';
import { NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { EnvConfig } from '../../config/env.schema.js';
import {
  buildImportStorageKey,
  StorageService,
} from './storage.service.js';

describe('StorageService', () => {
  const send = vi.fn();
  const destroy = vi.fn();
  const s3Client = { send, destroy } as unknown as S3Client;
  const configService = {
    get: vi.fn((key: keyof EnvConfig) =>
      key === 'MINIO_BUCKET' ? 'reconciliation-files' : undefined,
    ),
  } as unknown as ConfigService<EnvConfig, true>;

  let service: StorageService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new StorageService(s3Client, configService);
  });

  it('builds deterministic sanitized storage keys for imports', () => {
    expect(
      buildImportStorageKey('imp-123', '../folder/bank statement (2025).csv'),
    ).toBe('imports/imp-123/bank_statement__2025_.csv');
  });

  it('creates bucket when missing and uploads object', async () => {
    send
      .mockRejectedValueOnce({ $metadata: { httpStatusCode: 404 } })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({});

    await service.putObject({
      key: 'imports/1/test.csv',
      body: Buffer.from('a,b\n1,2'),
      contentType: 'text/csv',
    });

    expect(send).toHaveBeenCalledTimes(3);
    expect(send.mock.calls[0]?.[0]).toBeInstanceOf(HeadBucketCommand);
    expect(send.mock.calls[1]?.[0]).toBeInstanceOf(CreateBucketCommand);
    expect(send.mock.calls[2]?.[0]).toBeInstanceOf(PutObjectCommand);
  });

  it('streams an existing object from MinIO', async () => {
    const stream = Readable.from(Buffer.from('hello,world'));
    send.mockResolvedValueOnce({ Body: stream });

    const result = await service.getObjectStream('imports/1/test.csv');

    expect(send.mock.calls[0]?.[0]).toBeInstanceOf(GetObjectCommand);
    expect(result).toBe(stream);
  });

  it('throws NotFoundException when stored object does not exist', async () => {
    send.mockRejectedValueOnce({ name: 'NoSuchKey' });

    await expect(
      service.getObjectStream('imports/1/missing.csv'),
    ).rejects.toThrow(NotFoundException);
  });
});

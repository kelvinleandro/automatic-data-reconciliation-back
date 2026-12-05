import { Readable } from 'node:stream';
import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvConfig } from '../../config/env.schema.js';

export const STORAGE_S3_CLIENT = Symbol('STORAGE_S3_CLIENT');

export interface PutObjectInput {
  key: string;
  body: Buffer | Uint8Array | Readable;
  contentType: string;
}

export function sanitizeFileName(fileName: string): string {
  const baseName = fileName.split(/[\\/]/).pop() ?? 'file';
  const sanitized = baseName.replace(/[^a-zA-Z0-9._-]/g, '_');
  return sanitized.length > 0 ? sanitized : 'file';
}

export function buildImportStorageKey(
  importId: string,
  originalFileName: string,
): string {
  return `imports/${importId}/${sanitizeFileName(originalFileName)}`;
}

@Injectable()
export class StorageService implements OnModuleDestroy {
  private readonly logger = new Logger(StorageService.name);
  private readonly bucket: string;
  private bucketVerified = false;

  constructor(
    @Inject(STORAGE_S3_CLIENT)
    private readonly s3Client: S3Client,
    configService: ConfigService<EnvConfig, true>,
  ) {
    this.bucket = configService.get('MINIO_BUCKET', { infer: true });
  }

  onModuleDestroy(): void {
    this.s3Client.destroy();
  }

  async ensureBucketExists(): Promise<void> {
    if (this.bucketVerified) {
      return;
    }

    try {
      await this.s3Client.send(
        new HeadBucketCommand({ Bucket: this.bucket }),
      );
      this.bucketVerified = true;
    } catch (error) {
      const statusCode = (error as { $metadata?: { httpStatusCode?: number } })
        ?.$metadata?.httpStatusCode;
      const errorName = (error as { name?: string })?.name;

      if (
        statusCode === 404 ||
        errorName === 'NotFound' ||
        errorName === 'NoSuchBucket'
      ) {
        this.logger.log(`Creating storage bucket "${this.bucket}"`);
        await this.s3Client.send(
          new CreateBucketCommand({ Bucket: this.bucket }),
        );
        this.bucketVerified = true;
        return;
      }

      throw error;
    }
  }

  async putObject(input: PutObjectInput): Promise<void> {
    await this.ensureBucketExists();
    await this.s3Client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: input.key,
        Body: input.body,
        ContentType: input.contentType,
      }),
    );
  }

  async getObjectStream(key: string): Promise<Readable> {
    try {
      const response = await this.s3Client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );

      if (!response.Body) {
        throw new NotFoundException(`Stored object "${key}" has no content`);
      }

      if (response.Body instanceof Readable) {
        return response.Body;
      }

      const bytes = await response.Body.transformToByteArray();
      return Readable.from(Buffer.from(bytes));
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      const statusCode = (error as { $metadata?: { httpStatusCode?: number } })
        ?.$metadata?.httpStatusCode;
      const errorName = (error as { name?: string })?.name;
      if (statusCode === 404 || errorName === 'NoSuchKey') {
        throw new NotFoundException(`Stored object "${key}" not found`);
      }

      throw error;
    }
  }
}

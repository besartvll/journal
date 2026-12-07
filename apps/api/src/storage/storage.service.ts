import { Injectable } from "@nestjs/common";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

@Injectable()
export class StorageService {
  private readonly client = new S3Client({
    region: process.env.S3_REGION,
    endpoint: process.env.S3_ENDPOINT,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY ?? "",
      secretAccessKey: process.env.S3_SECRET_KEY ?? "",
    },
  });

  async checkBucketAccess() {
    if (!process.env.S3_ENDPOINT || !process.env.S3_BUCKET) {
      return "not_configured" as const;
    }
    try {
      await this.client.send(
        new HeadBucketCommand({ Bucket: process.env.S3_BUCKET }),
        { abortSignal: AbortSignal.timeout(2000) },
      );
      return "ok" as const;
    } catch {
      return "unavailable" as const;
    }
  }

  headObject(key: string) {
    return this.client.send(
      new HeadObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key }),
    );
  }

  async getObjectBuffer(key: string) {
    const object = await this.client.send(
      new GetObjectCommand({
        Bucket: process.env.S3_BUCKET,
        Key: key,
      }),
    );

    if (!object.Body) {
      throw new Error(`Storage object "${key}" has no body`);
    }

    const bytes = await object.Body.transformToByteArray();
    return Buffer.from(bytes);
  }

  putObjectBuffer(
    key: string,
    body: Buffer,
    contentType: string,
    metadata?: Record<string, string>,
  ) {
    return this.client.send(
      new PutObjectCommand({
        Bucket: process.env.S3_BUCKET,
        Key: key,
        Body: body,
        ContentType: contentType,
        Metadata: metadata,
      }),
    );
  }

  deleteObject(key: string) {
    return this.client.send(
      new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key }),
    );
  }
}

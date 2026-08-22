import { Injectable } from "@nestjs/common";
import {
  DeleteObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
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

  deleteObject(key: string) {
    return this.client.send(
      new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key }),
    );
  }
}

import "reflect-metadata";
import helmet from "helmet";
import { NestFactory } from "@nestjs/core";
import { RequestMethod, ValidationPipe } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module";
import { PrismaService } from "./prisma/prisma.service";
import { allowedOrigins, corsOrigin } from "./cors";

export async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const origins = allowedOrigins();
  app.use(helmet());
  app.enableCors({
    origin: corsOrigin(origins),
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.setGlobalPrefix("api", {
    exclude: [
      { path: "health", method: RequestMethod.GET },
      { path: "health/live", method: RequestMethod.GET },
      { path: "health/ready", method: RequestMethod.GET },
      { path: "health/database", method: RequestMethod.GET },
    ],
  });

  const swagger = new DocumentBuilder()
    .setTitle("Journal Management System API")
    .setDescription(
      "REST API for manuscript submission, editorial workflow, peer review, reminders, and publication tracking.",
    )
    .setVersion("0.1.0")
    .addBearerAuth()
    .build();
  if (process.env.NODE_ENV !== "production") {
    SwaggerModule.setup(
      "docs",
      app,
      SwaggerModule.createDocument(app, swagger),
    );
  }

  const port = Number(process.env.PORT ?? process.env.API_PORT ?? 3001);
  await app.listen(port, "0.0.0.0");

  const environment = process.env.NODE_ENV ?? "development";
  console.log(`Backend URL: http://localhost:${port}`);
  console.log(`Environment: ${environment}`);
  console.log(`CORS origins: ${origins.join(", ")}`);

  const prisma = app.get(PrismaService);
  try {
    await prisma.$queryRaw`SELECT 1`;
    console.log("Database connection: ok");
  } catch {
    console.log("Database connection: unavailable");
  }
}

if (require.main === module) {
  void bootstrap();
}

import { ValidationPipe, type INestApplication } from "@nestjs/common";

/** Shared by main.ts and the tests, so tests run the same pipeline as production. */
export function configure(app: INestApplication): INestApplication {
  app.setGlobalPrefix("api", { exclude: ["graphql"] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();
  return app;
}

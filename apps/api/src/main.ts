import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { ROOT } from "@wms/domain";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { AppModule } from "./app.module";
import { configure } from "./setup";

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configure(app);
  // In the container the API also serves the built dashboard.
  const web = process.env.WEB_DIST ?? join(ROOT, "apps", "web", "dist", "web", "browser");
  if (existsSync(web)) {
    app.useStaticAssets(web);
    // client-side routes (/results) get the dashboard's index.html
    app.use((req: { method: string; path: string }, res: { sendFile: (p: string) => void }, next: () => void) => {
      if (req.method === "GET" && !req.path.startsWith("/api") && !req.path.startsWith("/graphql") && !req.path.includes(".")) res.sendFile(join(web, "index.html"));
      else next();
    });
  }
  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  console.log(`wms-exception-desk API on :${port} (dashboard ${existsSync(web) ? "served" : "not built"})`);
}

void bootstrap();

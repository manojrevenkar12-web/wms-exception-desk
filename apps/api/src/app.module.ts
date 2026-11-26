import { ApolloDriver, type ApolloDriverConfig } from "@nestjs/apollo";
import { Module } from "@nestjs/common";
import { GraphQLModule } from "@nestjs/graphql";
import { DeskController } from "./desk/desk.controller";
import { DeskResolver } from "./desk/desk.resolver";
import { DeskService } from "./desk/desk.service";
import { HealthController } from "./health/health.controller";
import { ResultsController } from "./results/results.controller";

@Module({
  imports: [
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      autoSchemaFile: true,
      sortSchema: true,
      path: "/graphql",
      playground: false,
    }),
  ],
  controllers: [DeskController, ResultsController, HealthController],
  providers: [DeskService, DeskResolver],
})
export class AppModule {}

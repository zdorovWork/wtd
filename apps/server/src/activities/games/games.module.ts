import { Module } from "@nestjs/common";
import { GamesController } from "./games.controller";
import { GamesRepository } from "./games.repository";
import { GamesService } from "./games.service";
import { GamesQuestionsRepository } from "./games-questions.repository";

@Module({
  controllers: [GamesController],
  providers: [GamesRepository, GamesQuestionsRepository, GamesService],
})
export class GamesModule {}

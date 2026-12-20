import { Module } from "@nestjs/common";
import { GamesModule } from "./activities/games/games.module";
import { MoviesModule } from "./activities/movies/movies.module";
import { CategoriesModule } from "./categories/categories.module";
import { PostgresModule } from "./postgres.module";

@Module({
  imports: [PostgresModule, CategoriesModule, GamesModule, MoviesModule],
})
export class AppModule {}

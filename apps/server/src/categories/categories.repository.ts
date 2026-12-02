import { Inject, Injectable } from "@nestjs/common";
import { PostgresService } from "../postgres";
import type { TCategoryRow } from "./types";

@Injectable()
export class CategoriesRepository {
  constructor(
    @Inject(PostgresService) private readonly postgres: PostgresService,
  ) {}

  async list(): Promise<TCategoryRow[]> {
    const result = await this.postgres.pool.query<TCategoryRow>(
      "SELECT slug, name, activity_count FROM categories ORDER BY slug",
    );

    return result.rows;
  }
}

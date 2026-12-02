import { Inject, Injectable } from "@nestjs/common";
import { CategoriesRepository } from "./categories.repository";
import type { TCategory } from "./types";

@Injectable()
export class CategoriesService {
  constructor(
    @Inject(CategoriesRepository)
    private readonly categoriesRepository: CategoriesRepository,
  ) {}

  async list(): Promise<TCategory[]> {
    const categories = await this.categoriesRepository.list();

    return categories.map<TCategory>((category) => ({
      slug: category.slug,
      name: category.name,
      activityCount: category.activity_count,
    }));
  }
}

import { Controller, Get, Inject } from "@nestjs/common";
import { CategoriesService } from "./categories.service";
import type { TCategory } from "./types";

@Controller("categories")
export class CategoriesController {
  constructor(
    @Inject(CategoriesService)
    private readonly categoriesService: CategoriesService,
  ) {}

  @Get()
  list(): Promise<TCategory[]> {
    return this.categoriesService.list();
  }
}

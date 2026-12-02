import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
} from "@nestjs/common";
import { NextStepBodyDto } from "../../session/next-step.dto";
import type { NextStepResponse } from "../../session/present-next-step";
import { MoviesService } from "./movies.service";
import type { TMovie } from "./types";

@Controller("movies")
export class MoviesController {
  constructor(
    @Inject(MoviesService)
    private readonly moviesService: MoviesService,
  ) {}

  @Get("activities/:slug")
  getActivity(@Param("slug") slug: string): Promise<TMovie> {
    return this.moviesService.getActivity(slug);
  }

  @Post("next-step")
  @HttpCode(200)
  computeNextStep(@Body() body: NextStepBodyDto): Promise<NextStepResponse> {
    return this.moviesService.computeNextStep(body);
  }
}

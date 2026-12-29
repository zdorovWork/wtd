import { Controller, Get, HttpCode, Inject, Param, Post } from "@nestjs/common";
import { ValidatedBody } from "../../common/decorators/validated-body.decorator";
import {
  AnswerCountPipe,
  NextStepTiming,
  RequestCategory,
} from "../../observability/observability.module";
import { NextStepBodyDto } from "../../session/next-step.dto";
import type { TNextStepResponse } from "../../session/present-next-step";
import { MoviesService } from "./movies.service";
import type { TMovie } from "./types";

@RequestCategory("movies")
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
  @NextStepTiming()
  @HttpCode(200)
  computeNextStep(
    @ValidatedBody(NextStepBodyDto, AnswerCountPipe) body: NextStepBodyDto,
  ): Promise<TNextStepResponse> {
    return this.moviesService.computeNextStep(body);
  }
}

import { Controller, Get, HttpCode, Inject, Param, Post } from "@nestjs/common";
import { ValidatedBody } from "../../common/decorators/validated-body.decorator";
import {
  AnswerCountPipe,
  NextStepTiming,
  RequestCategory,
} from "../../observability/observability.module";
import { NextStepBodyDto } from "../../session/next-step.dto";
import type { TNextStepResponse } from "../../session/present-next-step";
import { GamesService } from "./games.service";
import type { TGame } from "./types";

@RequestCategory("games")
@Controller("games")
export class GamesController {
  constructor(
    @Inject(GamesService)
    private readonly gamesService: GamesService,
  ) {}

  @Get("activities/:slug")
  getActivity(@Param("slug") slug: string): Promise<TGame> {
    return this.gamesService.getActivity(slug);
  }

  @Post("next-step")
  @NextStepTiming()
  @HttpCode(200)
  computeNextStep(
    @ValidatedBody(NextStepBodyDto, AnswerCountPipe) body: NextStepBodyDto,
  ): Promise<TNextStepResponse> {
    return this.gamesService.computeNextStep(body);
  }
}
